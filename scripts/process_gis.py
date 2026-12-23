#!/usr/bin/env python3
"""
Preprocess official Mato Grosso do Sul GIS shapefiles from:
  - sig_mh_ms_2024.zip (CPRM / SGB 2024 - Mapa Hidrogeológico de MS)
  - Download_Base_Hidrografica_MS.zip (IMASUL - Base Hidrográfica SIRGAS 2000)

Outputs compact, simplified, hydrologically-oriented JSON datasets into web/data/.
Pure Python (standard library only).
"""

import json
import math
import os
import struct
import zipfile
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SIG_ZIP = os.path.join(ROOT, "sig_mh_ms_2024.zip")
BH_ZIP = os.path.join(ROOT, "Download_Base_Hidrografica_MS.zip")
OUT_DIR = os.path.join(ROOT, "web", "data")
os.makedirs(OUT_DIR, exist_ok=True)


# ---------------------------------------------------------------------------
# Pure-Python Shapefile + DBF reader
# ---------------------------------------------------------------------------
def read_dbf(z, path, encoding="utf-8"):
    data = z.read(path)
    num_rec, header_len, rec_len = struct.unpack("<IHH", data[4:12])
    fields = []
    pos = 32
    while pos < header_len - 1:
        fd = data[pos : pos + 32]
        if not fd or fd[0] == 0x0D:
            break
        fname = fd[:11].split(b"\x00")[0].decode("latin1")
        ftype = chr(fd[11])
        flen = fd[16]
        fields.append((fname, ftype, flen))
        pos += 32

    rows = []
    for i in range(num_rec):
        off = header_len + i * rec_len
        raw = data[off : off + rec_len]
        if not raw or raw[0:1] == b"*":
            rows.append(None)
            continue
        idx = 1
        row = {}
        for fn, ft, fl in fields:
            val = raw[idx : idx + fl].decode(encoding, errors="replace").strip()
            row[fn] = val
            idx += fl
        rows.append(row)
    return rows


def iter_shp(z, path):
    with z.open(path) as f:
        f.read(100)  # file header
        while True:
            rh = f.read(8)
            if len(rh) < 8:
                break
            _, clen = struct.unpack(">II", rh)
            content = f.read(clen * 2)
            if len(content) < 4:
                break
            stype = struct.unpack("<I", content[:4])[0]
            if stype == 0:
                yield ("Null", None)
            elif stype in (1, 11, 21):  # Point
                x, y = struct.unpack("<dd", content[4:20])
                yield ("Point", (x, y))
            elif stype in (3, 13, 23, 5, 15, 25):  # PolyLine / Polygon
                nparts, npts = struct.unpack("<II", content[36:44])
                parts = struct.unpack(f"<{nparts}I", content[44 : 44 + 4 * nparts])
                pts_off = 44 + 4 * nparts
                coords = struct.unpack(f"<{npts * 2}d", content[pts_off : pts_off + npts * 16])
                rings = []
                for pi in range(nparts):
                    s = parts[pi]
                    e = parts[pi + 1] if pi + 1 < nparts else npts
                    ring = [(coords[j * 2], coords[j * 2 + 1]) for j in range(s, e)]
                    rings.append(ring)
                kind = "PolyLine" if stype in (3, 13, 23) else "Polygon"
                yield (kind, rings)
            else:
                yield ("Other", None)


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------
def dp_simplify(pts, tol):
    """Iterative Douglas-Peucker simplification preserving endpoints (and flow direction)."""
    n = len(pts)
    if n <= 2 or tol <= 0:
        return pts
    tol2 = tol * tol
    keep = [False] * n
    keep[0] = True
    keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        s, e = stack.pop()
        if e - s <= 1:
            continue
        x1, y1 = pts[s]
        x2, y2 = pts[e]
        dx = x2 - x1
        dy = y2 - y1
        denom = dx * dx + dy * dy
        max_d2 = -1.0
        idx = -1
        for i in range(s + 1, e):
            px, py = pts[i]
            if denom == 0.0:
                d2 = (px - x1) ** 2 + (py - y1) ** 2
            else:
                t = ((px - x1) * dx + (py - y1) * dy) / denom
                if t < 0.0:
                    t = 0.0
                elif t > 1.0:
                    t = 1.0
                cx = x1 + t * dx
                cy = y1 + t * dy
                d2 = (px - cx) ** 2 + (py - cy) ** 2
            if d2 > max_d2:
                max_d2 = d2
                idx = i
        if max_d2 > tol2 and idx != -1:
            keep[idx] = True
            stack.append((s, idx))
            stack.append((idx, e))
    return [pts[i] for i in range(n) if keep[i]]


def round_ring(pts, digits=4):
    return [[round(x, digits), round(y, digits)] for x, y in pts]


def ring_area_deg2(pts):
    a = 0.0
    n = len(pts)
    for i in range(n - 1):
        a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return abs(a) * 0.5


def line_length_km(pts):
    """Approximate length in km at MS latitude (~20.5°S)."""
    total = 0.0
    cos_lat = 0.9367  # cos(20.5 deg)
    for i in range(len(pts) - 1):
        dx = (pts[i + 1][0] - pts[i][0]) * 111.32 * cos_lat
        dy = (pts[i + 1][1] - pts[i][1]) * 110.57
        total += math.hypot(dx, dy)
    return total


def point_in_ring(x, y, ring):
    inside = False
    n = len(ring)
    j = n - 1
    for i in range(n):
        xi, yi = ring[i]
        xj, yj = ring[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi):
            inside = not inside
        j = i
    return inside


def ring_bbox(ring):
    xs = [p[0] for p in ring]
    ys = [p[1] for p in ring]
    return (min(xs), min(ys), max(xs), max(ys))


def cardinal_direction(dx, dy):
    if abs(dx) < 1e-9 and abs(dy) < 1e-9:
        return "Variável"
    angle = math.degrees(math.atan2(dy, dx))  # 0=E, 90=N, -90=S, 180=W
    dirs = [
        (22.5, "Oeste → Leste"),
        (67.5, "Sudoeste → Nordeste"),
        (112.5, "Sul → Norte"),
        (157.5, "Sudeste → Noroeste"),
        (180.1, "Leste → Oeste"),
    ]
    neg_dirs = [
        (-22.5, "Oeste → Leste"),
        (-67.5, "Noroeste → Sudeste"),
        (-112.5, "Norte → Sul"),
        (-157.5, "Nordeste → Sudoeste"),
        (-180.1, "Leste → Oeste"),
    ]
    if angle >= 0:
        for lim, label in dirs:
            if angle <= lim:
                return label
    else:
        for lim, label in neg_dirs:
            if angle >= lim:
                return label
    return "Leste → Oeste"


def merge_directed_segments(segments, snap_tol=0.0008):
    """
    Merge directed polylines (upstream -> downstream) whose end connects to another's start.
    Preserves exact hydrological flow direction.
    """
    if len(segments) <= 1:
        return segments

    def key(pt):
        return (round(pt[0] / snap_tol), round(pt[1] / snap_tol))

    starts = defaultdict(list)
    for idx, seg in enumerate(segments):
        starts[key(seg[0])].append(idx)

    used = [False] * len(segments)
    # Prefer starting from headwaters (nodes that aren't the end of another segment)
    end_keys = {key(seg[-1]) for seg in segments}
    order = [i for i, seg in enumerate(segments) if key(seg[0]) not in end_keys]
    order.extend(i for i, seg in enumerate(segments) if key(seg[0]) in end_keys)

    merged = []
    for idx in order:
        if used[idx]:
            continue
        used[idx] = True
        chain = list(segments[idx])
        while True:
            ek = key(chain[-1])
            cands = starts.get(ek)
            next_idx = None
            if cands:
                best_d = snap_tol * 1.8
                for ci in cands:
                    if used[ci]:
                        continue
                    d = math.hypot(chain[-1][0] - segments[ci][0][0], chain[-1][1] - segments[ci][0][1])
                    if d <= best_d:
                        best_d = d
                        next_idx = ci
            if next_idx is None:
                break
            used[next_idx] = True
            chain.extend(segments[next_idx][1:])
        merged.append(chain)
    return merged


def _sample_polyline(line, min_step):
    """Subsample polyline vertices keeping start/end and points spaced by ~min_step."""
    pts = [line[0]]
    min_step2 = min_step * min_step
    lx, ly = line[0]
    for p in line[1:-1]:
        dx = p[0] - lx
        dy = p[1] - ly
        if dx * dx + dy * dy >= min_step2:
            pts.append(p)
            lx, ly = p
    if line[-1] != pts[-1]:
        pts.append(line[-1])
    return pts


def split_spatial_components(lines, gap_tol=0.2):
    """Split disconnected homonymous river segments into separate spatial components via spatial grid hash."""
    n = len(lines)
    if n <= 1:
        return [lines] if lines else []

    parent = list(range(n))

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    tol2 = gap_tol * gap_tol
    inv_tol = 1.0 / gap_tol
    min_step = gap_tol * 0.25
    grid = defaultdict(list)

    for i, line in enumerate(lines):
        pts = _sample_polyline(line, min_step)
        for x, y in pts:
            gx = math.floor(x * inv_tol)
            gy = math.floor(y * inv_tol)
            for dx in (-1, 0, 1):
                for dy in (-1, 0, 1):
                    cell = grid.get((gx + dx, gy + dy))
                    if not cell:
                        continue
                    for j, x2, y2 in cell:
                        ri, rj = find(i), find(j)
                        if ri == rj:
                            continue
                        ddx = x - x2
                        ddy = y - y2
                        if ddx * ddx + ddy * ddy <= tol2:
                            parent[ri] = rj
            grid[(gx, gy)].append((i, x, y))

    clusters = defaultdict(list)
    for i in range(n):
        clusters[find(i)].append(lines[i])
    return list(clusters.values())


# ---------------------------------------------------------------------------
# Main river names (principais rios de MS)
# ---------------------------------------------------------------------------
MAIN_RIVER_NAMES = {
    "rio paraná",
    "rio paraguai",
    "rio taquari",
    "rio miranda",
    "rio aquidauana",
    "rio pardo",
    "rio verde",
    "rio sucuriú",
    "rio ivinhema",
    "rio ivinheima",
    "rio amambaí",
    "rio iguatemi",
    "rio apa",
    "rio negro",
    "rio corrente",
    "rio correntes",
    "rio aporé",
    "rio da prata apore ou do peixe",
    "rio santana",
    "rio quitéria",
    "rio da quitéria",
    "rio coxim",
    "rio jauru",
    "rio brilhante",
    "rio dourados",
    "rio vacaria",
    "rio anhanduí",
    "rio inhanduí",
    "rio itiquira",
    "rio nabileque",
    "rio formoso",
    "rio da prata",
    "rio salobra",
    "rio taboco",
    "rio novo",
    "rio perdido",
    "rio caracol",
    "rio piquiri",
    "rio são lourenço",
    "rio santa maria",
    "rio indaiá grande",
    "rio são domingos",
    "rio taquaruçu",
    "rio paranaíba",
    "rio grande",
}

REGIONAL_POLES = {
    "Dourados",
    "Três Lagoas",
    "Corumbá",
    "Ponta Porã",
    "Naviraí",
    "Nova Andradina",
    "Aquidauana",
    "Sidrolândia",
    "Paranaíba",
    "Maracaju",
    "Coxim",
    "Amambai",
    "Chapadão do Sul",
    "Rio Brilhante",
    "Jardim",
    "Bonito",
    "Miranda",
    "Cassilândia",
    "Bataguassu",
    "Ivinhema",
    "São Gabriel do Oeste",
    "Aparecida do Taboado",
    "Porto Murtinho",
    "Bela Vista",
    "Mundo Novo",
    "Costa Rica",
}


def classify_watercourse(name):
    low = name.lower().strip()
    if low in MAIN_RIVER_NAMES:
        return "principal"
    first = low.split()[0] if low else ""
    if first in ("rio", "riozinho"):
        return "afluente"
    if first in ("ribeirão", "ribeirãozinho", "ribeião"):
        return "ribeirao"
    return "corrego"


def save_json(filename, obj):
    path = os.path.join(OUT_DIR, filename)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = os.path.getsize(path) / 1024.0
    print(f"Wrote {filename}: {size_kb:.1f} KB")


def main():
    print("1/6 Processing MS boundary & 15 sub-basins from sig_mh_ms_2024.zip...")
    bacias_list = []
    bacia_polys_for_lookup = []

    with zipfile.ZipFile(SIG_ZIP) as z:
        # State boundary
        area_rows = read_dbf(z, "PLANIMETRIA/Area_MS.dbf", "utf-8")
        area_rings = []
        for (kind, rings), row in zip(iter_shp(z, "PLANIMETRIA/Area_MS.shp"), area_rows):
            if kind == "Polygon":
                for r in rings:
                    if ring_area_deg2(r) > 0.001:
                        area_rings.append(round_ring(dp_simplify(r, 0.008), 4))
        save_json("ms_boundary.json", {"nome": "Mato Grosso do Sul", "area_km2": 357142, "rings": area_rings})

        # 15 Bacias Hidrográficas
        b_rows = read_dbf(z, "BACIAS_HIDROGRAFICAS/Bacias_Hidrograficas_MS.dbf", "utf-8")
        for (kind, rings), row in zip(iter_shp(z, "BACIAS_HIDROGRAFICAS/Bacias_Hidrograficas_MS.shp"), b_rows):
            if not row or kind != "Polygon":
                continue
            no = int(row["No"])
            nome = row["UHE_NM"]
            regiao = row["UHE_NM_RHI"]  # Paraguai or Paraná
            legenda = row["Legenda"]
            area_km2 = round(float(row["Shape_Area"] or 0) * 11550)
            simp_rings = []
            largest_ring = None
            largest_a = -1.0
            for r in rings:
                a = ring_area_deg2(r)
                if a > 0.0005:
                    sr = dp_simplify(r, 0.008)
                    simp_rings.append(round_ring(sr, 4))
                    if a > largest_a:
                        largest_a = a
                        largest_ring = sr
            if largest_ring:
                cx = sum(p[0] for p in largest_ring) / len(largest_ring)
                cy = sum(p[1] for p in largest_ring) / len(largest_ring)
                bacia_polys_for_lookup.append((no, nome, regiao, ring_bbox(largest_ring), largest_ring))
            else:
                cx, cy = -54.5, -20.5
            bacias_list.append({
                "no": no,
                "nome": nome,
                "regiao": regiao,
                "legenda": legenda,
                "area_km2": area_km2,
                "center": [round(cx, 4), round(cy, 4)],
                "rings": simp_rings,
            })
        bacias_list.sort(key=lambda b: b["no"])
        save_json("bacias.json", bacias_list)

        def lookup_bacia(lon, lat):
            for no, nome, regiao, (x0, y0, x1, y1), ring in bacia_polys_for_lookup:
                if x0 <= lon <= x1 and y0 <= lat <= y1:
                    if point_in_ring(lon, lat, ring):
                        return no, nome, regiao
            # fallback nearest center
            best = min(bacias_list, key=lambda b: (b["center"][0] - lon) ** 2 + (b["center"][1] - lat) ** 2)
            return best["no"], best["nome"], best["regiao"]

        # Urban centers (Capital + 76 Cities)
        print("2/6 Processing urban centers (Capital + Cidades)...")
        cidades = []
        cap_rows = read_dbf(z, "PLANIMETRIA/Capital_MS.dbf", "utf-8")
        for (kind, pt), row in zip(iter_shp(z, "PLANIMETRIA/Capital_MS.shp"), cap_rows):
            if kind == "Point" and row:
                no, bnome, reg = lookup_bacia(pt[0], pt[1])
                cidades.append({
                    "nome": "Campo Grande",
                    "tier": "capital",
                    "lon": round(pt[0], 4),
                    "lat": round(pt[1], 4),
                    "bacia_no": no,
                    "bacia": bnome,
                    "regiao": reg,
                })
        cid_rows = read_dbf(z, "PLANIMETRIA/Cidade_MS.dbf", "utf-8")
        seen_cities = {"Campo Grande"}
        for (kind, pt), row in zip(iter_shp(z, "PLANIMETRIA/Cidade_MS.shp"), cid_rows):
            if kind == "Point" and row:
                nome = row["NM_NOME"].strip()
                if not nome or nome in seen_cities:
                    continue
                seen_cities.add(nome)
                no, bnome, reg = lookup_bacia(pt[0], pt[1])
                tier = "polo" if nome in REGIONAL_POLES else "municipio"
                cidades.append({
                    "nome": nome,
                    "tier": tier,
                    "lon": round(pt[0], 4),
                    "lat": round(pt[1], 4),
                    "bacia_no": no,
                    "bacia": bnome,
                    "regiao": reg,
                })
        cidades.sort(key=lambda c: (0 if c["tier"] == "capital" else (1 if c["tier"] == "polo" else 2), c["nome"]))
        save_json("cidades.json", cidades)
        print(f"  Total urban centers: {len(cidades)}")

        # Hydrogeology (Aquifer systems from CPRM 2024)
        print("3/6 Processing hydrogeology (aquifer systems)...")
        h_rows = read_dbf(z, "HIDROGEOLOGIA/Hidrogeologia_MS.dbf", "utf-8")
        aquifer_groups = defaultdict(list)
        for (kind, rings), row in zip(iter_shp(z, "HIDROGEOLOGIA/Hidrogeologia_MS.shp"), h_rows):
            if kind != "Polygon" or not row:
                continue
            afl = (row.get("NOM_UE_AFL") or "").strip()
            sub = (row.get("NOM_UE_SUB") or "").strip()
            sgl = (row.get("SGL_UE_AFL") or "").strip()
            combined = f"{afl} {sub} {sgl}".lower()
            if "pantanal" in combined or "aluv" in combined or "q2" in combined or "q1" in combined:
                grp = "Sistema Aquífero Pantanal / Aluvionar"
            elif "botucatu" in combined or "piramb" in combined or "guarani" in combined:
                grp = "Sistema Aquífero Guarani (Botucatu/Pirambóia)"
            elif "serra geral" in combined:
                grp = "Sistema Aquífero Serra Geral (Basaltos)"
            elif "caiuá" in combined or "bauru" in combined or "santo anast" in combined:
                grp = "Sistema Aquífero Bauru-Caiuá"
            else:
                grp = "Domínio Fraturado / Embasamento"
            for r in rings:
                if ring_area_deg2(r) > 0.008:
                    sr = dp_simplify(r, 0.015)
                    if len(sr) >= 4:
                        aquifer_groups[grp].append(round_ring(sr, 3))
        hidro_out = [{"nome": k, "rings": v} for k, v in aquifer_groups.items()]
        save_json("hidrogeologia.json", hidro_out)

        # Water bodies from sig_mh_ms_2024 (clean wide rivers & reservoirs)
        print("4/6 Processing water bodies (massas d'água)...")
        m_rows = read_dbf(z, "HIDROGRAFIA/Massa_de_Agua_MS.dbf", "utf-8")
        massas = []
        for (kind, rings), row in zip(iter_shp(z, "HIDROGRAFIA/Massa_de_Agua_MS.shp"), m_rows):
            if kind != "Polygon" or not row:
                continue
            nome = (row.get("NOME") or "").strip()
            tipo = (row.get("TIPO") or "").strip()
            simp = []
            for r in rings:
                if ring_area_deg2(r) > 0.00015:
                    sr = dp_simplify(r, 0.004)
                    if len(sr) >= 4:
                        simp.append(round_ring(sr, 4))
            if simp:
                massas.append({"nome": nome, "tipo": tipo, "rings": simp})
        save_json("massas_agua.json", massas)

    # Now process Download_Base_Hidrografica_MS.zip
    with zipfile.ZipFile(BH_ZIP) as z:
        print("5/6 Processing Pantanal / flooded areas...")
        aa_rows = read_dbf(z, "AREA_ALAGADA_SIRGAS_2000_1.dbf", "utf-8")
        alagadas = []
        for (kind, rings), row in zip(iter_shp(z, "AREA_ALAGADA_SIRGAS_2000_1.shp"), aa_rows):
            if kind != "Polygon":
                continue
            for r in rings:
                if ring_area_deg2(r) > 0.003:
                    sr = dp_simplify(r, 0.012)
                    if len(sr) >= 4:
                        alagadas.append(round_ring(sr, 3))
        save_json("pantanal.json", {"rings": alagadas})
        print(f"  Pantanal polygons kept: {len(alagadas)}")

        print("6/6 Processing hydrologically-oriented watercourses (CURSO_DE_AGUA_SIRGAS_2000_1)...")
        c_rows = read_dbf(z, "CURSO_DE_AGUA_SIRGAS_2000_1.dbf", "utf-8")

        BORDER_TRUNK_RIVERS = {"rio paraguai", "rio paraná", "rio paranaíba", "rio grande"}

        # Group named watercourses by (nome, sub-basin) so homonyms in different basins stay separate!
        # Only border trunk rivers (Paraguai, Paraná, Paranaíba, Grande) remain unified across sub-basins.
        grouped = defaultdict(list)
        total_named = 0

        for (kind, rings), row in zip(iter_shp(z, "CURSO_DE_AGUA_SIRGAS_2000_1.shp"), c_rows):
            if kind != "PolyLine" or not row:
                continue
            nome = (row.get("NOME") or row.get("COMUM") or "").strip()
            if not nome:
                continue
            total_named += 1
            low = nome.lower()
            regime = (row.get("REGIME") or "Permanente").strip() or "Permanente"
            for r in rings:
                if len(r) < 2:
                    continue
                if low in BORDER_TRUNK_RIVERS:
                    b_key = "trunk"
                else:
                    mid = r[len(r) // 2]
                    b_no, _, _ = lookup_bacia(mid[0], mid[1])
                    b_key = b_no
                grouped[(nome, b_key)].append((r, regime))

        print(f"  Named segments scanned: {total_named}, basin-separated watercourses: {len(grouped)}")

        out_principais = []
        out_afluentes = []
        out_corregos = []

        for (nome, b_key), seg_items in grouped.items():
            raw_segs = [s[0] for s in seg_items]
            # Majority regime
            perm_cnt = sum(1 for _, reg in seg_items if reg.lower().startswith("perm"))
            regime = "Permanente" if perm_cnt >= len(seg_items) / 2 else "Intermitente"

            # Merge connected upstream -> downstream segments!
            merged = merge_directed_segments(raw_segs, snap_tol=0.001)

            low = nome.lower()
            low_first = low.split()[0] if low else ""
            gap_tol = 0.2 if low_first in ("rio", "riozinho") else 0.08
            components = [merged] if b_key == "trunk" else split_spatial_components(merged, gap_tol=gap_tol)

            for comp in components:
                # Compute total length & net flow direction
                total_km = 0.0
                net_dx = 0.0
                net_dy = 0.0
                for m in comp:
                    total_km += line_length_km(m)
                    net_dx += m[-1][0] - m[0][0]
                    net_dy += m[-1][1] - m[0][1]

                tier = classify_watercourse(nome)
                # If a homonym shares a main-river name (e.g. small Rio Taquari in Paraná basin)
                # but is short, classify it as afluente rather than Rio Principal
                if tier == "principal" and low not in BORDER_TRUNK_RIVERS and total_km < 45.0:
                    tier = "afluente"

                # Filter tiny córregos/ribeirões to keep browser super fast while preserving rich detail
                if tier == "corrego" and total_km < 12.0:
                    continue
                if tier == "ribeirao" and total_km < 8.0:
                    continue
                if tier == "afluente" and total_km < 6.0:
                    continue

                # Simplify tolerance by tier
                tol = 0.004 if tier == "principal" else (0.006 if tier in ("afluente", "ribeirao") else 0.008)
                digits = 4 if tier == "principal" else 3

                lines = []
                for m in comp:
                    sm = dp_simplify(m, tol)
                    if len(sm) >= 2:
                        lines.append(round_ring(sm, digits))
                if not lines:
                    continue

                # Resolve sub-basin & hydrographic region
                if b_key == "trunk":
                    longest = max(lines, key=len)
                    mid = longest[len(longest) // 2]
                    b_no, b_nome, regiao = lookup_bacia(mid[0], mid[1])
                    if low == "rio paraguai":
                        regiao = "Paraguai"
                    else:
                        regiao = "Paraná"
                else:
                    b_info = next(b for b in bacias_list if b["no"] == b_key)
                    b_no = b_info["no"]
                    b_nome = b_info["nome"]
                    regiao = b_info["regiao"]

                feat = {
                    "n": nome,
                    "t": tier,
                    "r": regime[0],  # 'P' or 'I'
                    "rg": regiao,    # 'Paraguai' or 'Paraná'
                    "bn": b_no,
                    "b": b_nome,
                    "km": round(total_km, 1),
                    "dir": cardinal_direction(net_dx, net_dy),
                    "l": lines,
                }
                if tier == "principal":
                    out_principais.append(feat)
                elif tier in ("afluente", "ribeirao"):
                    out_afluentes.append(feat)
                else:
                    out_corregos.append(feat)

        # Sort by length descending so major rivers render & search first
        out_principais.sort(key=lambda x: -x["km"])
        out_afluentes.sort(key=lambda x: -x["km"])
        out_corregos.sort(key=lambda x: -x["km"])

        print(f"  Kept: {len(out_principais)} principais, {len(out_afluentes)} afluentes/ribeirões, {len(out_corregos)} córregos/corixos")
        save_json("rios_principais.json", out_principais)
        save_json("afluentes.json", out_afluentes)
        save_json("corregos.json", out_corregos)

    print("Done! All web datasets generated successfully.")


if __name__ == "__main__":
    main()

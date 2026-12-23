#!/usr/bin/env python3
"""
Process official Brazilian GIS datasets (ANA/SNIRH + IBGE) from raw_data/
into compact, hydrologically-oriented JSON datasets for web/data/.

Pure Python (standard library only: sqlite3, struct, zipfile, json, math).
Supports both Shapefiles (.zip) and GeoPackages (.gpkg) with R-Tree spatial filtering.

Usage:
  python3 scripts/process_brasil.py --inspect
  python3 scripts/process_brasil.py --brasil
  python3 scripts/process_brasil.py --uf SP
  python3 scripts/process_brasil.py --uf SP MG PR
  python3 scripts/process_brasil.py --all-ufs
"""

import argparse
import heapq
import json
import math
import os
import sqlite3
import struct
import zipfile
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "raw_data")
WEB_DATA = os.path.join(ROOT, "web", "data")

RAW_FILES = {
    "uf": os.path.join(RAW_DIR, "BR_UF_2025.zip"),
    "regioes": os.path.join(RAW_DIR, "SNIRH_RegioesHidrograficas_2020.zip"),
    "otto3": os.path.join(RAW_DIR, "geoft_bho_ach_otto_nivel_03.gpkg"),
    "otto4": os.path.join(RAW_DIR, "geoft_bho_ach_otto_nivel_04.gpkg"),
    "massas": os.path.join(RAW_DIR, "geoft_bho_massa_dagua_v2019.zip"),
    "bc250": os.path.join(RAW_DIR, "bc250_gpkg_2026-03-03.zip"),
    "cursos": os.path.join(RAW_DIR, "geoft_bho_curso_dagua.gpkg"),
}

STATE_CAPITAL_GEOCODES = {
    "1100205": "Porto Velho",
    "1200401": "Rio Branco",
    "1302603": "Manaus",
    "1400100": "Boa Vista",
    "1501402": "Belém",
    "1600303": "Macapá",
    "1721000": "Palmas",
    "2111300": "São Luís",
    "2211001": "Teresina",
    "2304400": "Fortaleza",
    "2408102": "Natal",
    "2507507": "João Pessoa",
    "2611606": "Recife",
    "2704302": "Maceió",
    "2800308": "Aracaju",
    "2927408": "Salvador",
    "3106200": "Belo Horizonte",
    "3205309": "Vitória",
    "3304557": "Rio de Janeiro",
    "3550308": "São Paulo",
    "4106902": "Curitiba",
    "4205407": "Florianópolis",
    "4314902": "Porto Alegre",
    "5002704": "Campo Grande",
    "5103403": "Cuiabá",
    "5208707": "Goiânia",
    "5300108": "Brasília",
}
STATE_CAPITALS = set(STATE_CAPITAL_GEOCODES.values())


# ---------------------------------------------------------------------------
# Pure-Python Shapefile + DBF reader
# ---------------------------------------------------------------------------
def find_in_zip(z, ext):
    matches = [n for n in z.namelist() if n.lower().endswith(ext.lower()) and not n.startswith("__MACOSX")]
    return matches[0] if matches else None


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
        f.read(100)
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
            elif stype in (1, 11, 21):
                x, y = struct.unpack("<dd", content[4:20])
                yield ("Point", (x, y))
            elif stype in (3, 13, 23, 5, 15, 25):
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
# Pure-Python GeoPackage Binary + WKB geometry parser
# ---------------------------------------------------------------------------
ENVELOPE_BYTES = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}


def _parse_wkb(buf, offset):
    if offset >= len(buf):
        return ("Null", None), offset
    byte_order = buf[offset]
    endian = "<" if byte_order == 1 else ">"
    raw_type = struct.unpack_from(endian + "I", buf, offset + 1)[0]
    pos = offset + 5

    # Handle EWKB flags & ISO WKB Z/M/ZM offsets
    has_z = bool(raw_type & 0x80000000)
    has_m = bool(raw_type & 0x40000000)
    has_srid = bool(raw_type & 0x20000000)
    if has_srid:
        pos += 4
    base_type = raw_type & 0x1FFFFFFF
    if base_type >= 3000:
        has_z = has_m = True
        base_type -= 3000
    elif base_type >= 2000:
        has_m = True
        base_type -= 2000
    elif base_type >= 1000:
        has_z = True
        base_type -= 1000

    dims = 2 + (1 if has_z else 0) + (1 if has_m else 0)
    pt_stride = dims * 8

    def read_pts(n):
        nonlocal pos
        if dims == 2:
            vals = struct.unpack_from(f"{endian}{n * 2}d", buf, pos)
            pos += n * 16
            return [(vals[i * 2], vals[i * 2 + 1]) for i in range(n)]
        pts = []
        for _ in range(n):
            x, y = struct.unpack_from(f"{endian}2d", buf, pos)
            pos += pt_stride
            pts.append((x, y))
        return pts

    if base_type == 1:  # Point
        pt = read_pts(1)[0]
        return ("Point", pt), pos
    elif base_type == 2:  # LineString
        n = struct.unpack_from(endian + "I", buf, pos)[0]
        pos += 4
        return ("PolyLine", [read_pts(n)]), pos
    elif base_type == 3:  # Polygon
        nrings = struct.unpack_from(endian + "I", buf, pos)[0]
        pos += 4
        rings = []
        for _ in range(nrings):
            n = struct.unpack_from(endian + "I", buf, pos)[0]
            pos += 4
            rings.append(read_pts(n))
        return ("Polygon", rings), pos
    elif base_type == 4:  # MultiPoint
        ngeom = struct.unpack_from(endian + "I", buf, pos)[0]
        pos += 4
        pts = []
        for _ in range(ngeom):
            (k, g), pos = _parse_wkb(buf, pos)
            if k == "Point" and g:
                pts.append(g)
        return ("Point", pts[0] if pts else None), pos
    elif base_type == 5:  # MultiLineString
        ngeom = struct.unpack_from(endian + "I", buf, pos)[0]
        pos += 4
        lines = []
        for _ in range(ngeom):
            (k, g), pos = _parse_wkb(buf, pos)
            if g:
                lines.extend(g)
        return ("PolyLine", lines), pos
    elif base_type == 6:  # MultiPolygon
        ngeom = struct.unpack_from(endian + "I", buf, pos)[0]
        pos += 4
        rings = []
        for _ in range(ngeom):
            (k, g), pos = _parse_wkb(buf, pos)
            if g:
                rings.extend(g)
        return ("Polygon", rings), pos
    return ("Other", None), len(buf)


def parse_gpkg_geom(blob):
    """Parse GeoPackage Standard Binary Geometry -> (kind, coords) + optional bbox."""
    if not blob or len(blob) < 8 or blob[:2] != b"GP":
        return ("Null", None)
    flags = blob[3]
    if flags & 0x10:  # empty geometry
        return ("Null", None)
    env_ind = (flags >> 1) & 0x07
    env_size = ENVELOPE_BYTES.get(env_ind, 0)
    wkb_offset = 8 + env_size
    (kind, geom), _ = _parse_wkb(blob, wkb_offset)
    return (kind, geom)


def gpkg_layers(conn):
    cur = conn.execute(
        "SELECT table_name, column_name, geometry_type_name FROM gpkg_geometry_columns"
    )
    return cur.fetchall()


def gpkg_has_rtree(conn, table, geom_col):
    rtree = f"rtree_{table}_{geom_col}"
    row = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?", (rtree,)
    ).fetchone()
    return rtree if row else None


def gpkg_pk_column(conn, table):
    cur = conn.execute(f'PRAGMA table_info("{table}")')
    cols = cur.fetchall()
    for c in cols:
        if c[5] == 1:
            return c[1]
    return "fid"


def iter_gpkg(conn, table, geom_col, select_cols=None, bbox=None):
    """Stream features from a GeoPackage table, using R-Tree spatial index when bbox is given."""
    cur = conn.execute(f'PRAGMA table_info("{table}")')
    all_cols = [c[1] for c in cur.fetchall()]
    if select_cols is None:
        attr_cols = [c for c in all_cols if c != geom_col]
    else:
        attr_cols = [c for c in select_cols if c in all_cols]

    col_sql = ", ".join([f't."{geom_col}"'] + [f't."{c}"' for c in attr_cols])
    rtree = gpkg_has_rtree(conn, table, geom_col) if bbox else None

    if bbox and rtree:
        pk = gpkg_pk_column(conn, table)
        minx, miny, maxx, maxy = bbox
        sql = (
            f'SELECT {col_sql} FROM "{table}" t '
            f'JOIN "{rtree}" r ON t."{pk}" = r.id '
            f"WHERE r.maxx >= ? AND r.minx <= ? AND r.maxy >= ? AND r.miny <= ?"
        )
        cursor = conn.execute(sql, (minx, maxx, miny, maxy))
    else:
        sql = f'SELECT {col_sql} FROM "{table}" t'
        cursor = conn.execute(sql)

    for row in cursor:
        blob = row[0]
        kind, geom = parse_gpkg_geom(blob)
        attrs = dict(zip(attr_cols, row[1:]))
        yield kind, geom, attrs


# ---------------------------------------------------------------------------
# Geometry helpers
# ---------------------------------------------------------------------------
def dp_simplify(pts, tol):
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
                d2 = (px - (x1 + t * dx)) ** 2 + (py - (y1 + t * dy)) ** 2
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
    for i in range(len(pts) - 1):
        a += pts[i][0] * pts[i + 1][1] - pts[i + 1][0] * pts[i][1]
    return abs(a) * 0.5


def rings_bbox(rings):
    xs = [p[0] for r in rings for p in r]
    ys = [p[1] for r in rings for p in r]
    return (min(xs), min(ys), max(xs), max(ys))


def bbox_intersects(a, b):
    return not (a[2] < b[0] or a[0] > b[2] or a[3] < b[1] or a[1] > b[3])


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


def point_in_multipolygon(x, y, poly_rings_with_bbox):
    for (x0, y0, x1, y1), ring in poly_rings_with_bbox:
        if x0 <= x <= x1 and y0 <= y <= y1 and point_in_ring(x, y, ring):
            return True
    return False


def line_length_km(pts, cos_lat=0.95):
    total = 0.0
    for i in range(len(pts) - 1):
        dx = (pts[i + 1][0] - pts[i][0]) * 111.32 * cos_lat
        dy = (pts[i + 1][1] - pts[i][1]) * 110.57
        total += math.hypot(dx, dy)
    return total


def cardinal_direction(dx, dy):
    if abs(dx) < 1e-9 and abs(dy) < 1e-9:
        return "Variável"
    angle = math.degrees(math.atan2(dy, dx))
    pos_dirs = [
        (22.5, "Oeste → Leste"), (67.5, "Sudoeste → Nordeste"),
        (112.5, "Sul → Norte"), (157.5, "Sudeste → Noroeste"), (180.1, "Leste → Oeste"),
    ]
    neg_dirs = [
        (-22.5, "Oeste → Leste"), (-67.5, "Noroeste → Sudeste"),
        (-112.5, "Norte → Sul"), (-157.5, "Nordeste → Sudoeste"), (-180.1, "Leste → Oeste"),
    ]
    for lim, label in (pos_dirs if angle >= 0 else neg_dirs):
        if (angle <= lim) if angle >= 0 else (angle >= lim):
            return label
    return "Leste → Oeste"


def merge_directed_segments(segments, snap_tol=0.001):
    """Merge connected river segments (even if some raw GIS segments were digitized backwards)
    into consistently oriented upstream -> downstream polylines using an undirected endpoint
    graph, degree-2 chain contraction, and majority-length hydrological orientation."""
    if len(segments) <= 1:
        return segments

    # 1. Cluster endpoints into graph nodes via spatial grid
    inv = 1.0 / snap_tol
    tol2 = (snap_tol * 1.6) ** 2
    grid = defaultdict(list)
    node_coords = []

    def get_node(pt):
        x, y = pt[0], pt[1]
        gx, gy = math.floor(x * inv), math.floor(y * inv)
        best_id, best_d2 = -1, tol2
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for nid in grid.get((gx + dx, gy + dy), ()):
                    nx, ny = node_coords[nid]
                    d2 = (x - nx) ** 2 + (y - ny) ** 2
                    if d2 < best_d2:
                        best_d2 = d2
                        best_id = nid
        if best_id != -1:
            return best_id
        nid = len(node_coords)
        node_coords.append((x, y))
        grid[(gx, gy)].append(nid)
        return nid

    edges = []  # (u, v, pts, length_km)
    adj = defaultdict(list)
    for seg in segments:
        if len(seg) < 2:
            continue
        u = get_node(seg[0])
        v = get_node(seg[-1])
        if u == v and len(seg) <= 2:
            continue
        lkm = line_length_km(seg, 0.96)
        eid = len(edges)
        edges.append((u, v, seg, lkm))
        adj[u].append(eid)
        if v != u:
            adj[v].append(eid)

    # 2. Contract degree-2 chains into maximal polylines while voting on original GIS direction
    used = [False] * len(edges)
    chains = []  # (start_node, end_node, pts, length_km, vote)

    def walk_chain(start_node, first_eid):
        used[first_eid] = True
        u, v, seg, lkm = edges[first_eid]
        if u == start_node:
            pts = list(seg)
            curr = v
            vote = lkm
        else:
            pts = list(reversed(seg))
            curr = u
            vote = -lkm
        total_km = lkm

        prev_eid = first_eid
        while curr != start_node and len(adj[curr]) == 2:
            e0, e1 = adj[curr]
            nxt = e1 if e0 == prev_eid else e0
            if used[nxt]:
                break
            used[nxt] = True
            prev_eid = nxt
            nu, nv, nseg, nlkm = edges[nxt]
            if nu == curr:
                pts.extend(nseg[1:])
                curr = nv
                vote += nlkm
            else:
                pts.extend(list(reversed(nseg))[1:])
                curr = nu
                vote -= nlkm
            total_km += nlkm
        return (start_node, curr, pts, total_km, vote)

    for nid, eids in list(adj.items()):
        if len(eids) != 2:
            for eid in eids:
                if not used[eid]:
                    chains.append(walk_chain(nid, eid))
    for eid in range(len(edges)):
        if not used[eid]:
            chains.append(walk_chain(edges[eid][0], eid))

    if not chains:
        return []

    # 3. Orient each connected component of chains consistently (diameter + potential)
    cadj = defaultdict(list)
    for cid, (u, v, pts, lkm, vote) in enumerate(chains):
        cadj[u].append((v, cid, lkm))
        if v != u:
            cadj[v].append((u, cid, lkm))

    visited_nodes = set()
    oriented = [None] * len(chains)

    def dijkstra(src):
        dist = {src: 0.0}
        prev = {}
        pq = [(0.0, src)]
        while pq:
            d, x = heapq.heappop(pq)
            if d > dist[x]:
                continue
            for y, cid, w in cadj[x]:
                nd = d + w
                if nd < dist.get(y, float("inf")):
                    dist[y] = nd
                    prev[y] = (x, cid)
                    heapq.heappush(pq, (nd, y))
        return dist, prev

    for start_n in list(cadj.keys()):
        if start_n in visited_nodes:
            continue
        comp_nodes = set()
        comp_cids = set()
        stack = [start_n]
        while stack:
            x = stack.pop()
            if x in comp_nodes:
                continue
            comp_nodes.add(x)
            for y, cid, _ in cadj[x]:
                comp_cids.add(cid)
                if y not in comp_nodes:
                    stack.append(y)
        visited_nodes.update(comp_nodes)

        if len(comp_cids) == 1:
            cid = next(iter(comp_cids))
            _, _, pts, _, vote = chains[cid]
            oriented[cid] = pts if vote >= 0 else list(reversed(pts))
            continue

        d0, _ = dijkstra(start_n)
        end_a = max(d0.keys(), key=lambda n: d0[n])
        d_a, prev_a = dijkstra(end_a)
        end_b = max(d_a.keys(), key=lambda n: d_a[n])

        diam_vote = 0.0
        cur = end_b
        while cur != end_a and cur in prev_a:
            p, cid = prev_a[cur]
            cu, cv, _, _, cvote = chains[cid]
            diam_vote += cvote if (cu == p and cv == cur) else -cvote
            cur = p

        if diam_vote < 0:
            end_a, end_b = end_b, end_a
            d_a, _ = dijkstra(end_a)
        d_b, _ = dijkstra(end_b)

        pot = {}
        for n in comp_nodes:
            da = d_a.get(n, 0.0)
            db = d_b.get(n, 0.0)
            pot[n] = da / (da + db) if (da + db) > 0 else 0.5

        for cid in comp_cids:
            u, v, pts, _, vote = chains[cid]
            if u == v:
                oriented[cid] = pts if vote >= 0 else list(reversed(pts))
            elif abs(pot[v] - pot[u]) > 1e-6:
                oriented[cid] = pts if pot[u] < pot[v] else list(reversed(pts))
            else:
                oriented[cid] = pts if vote >= 0 else list(reversed(pts))

    return [p for p in oriented if p]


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


def ensure_bc250_gpkg():
    """Extract bc250 .gpkg once into raw_data/ and reuse it across all UFs."""
    zip_path = RAW_FILES["bc250"]
    if not os.path.exists(zip_path):
        return None
    with zipfile.ZipFile(zip_path) as z:
        gpkg_name = find_in_zip(z, ".gpkg")
        if not gpkg_name:
            return None
        dest = os.path.join(RAW_DIR, os.path.basename(gpkg_name))
        if not os.path.exists(dest) or os.path.getsize(dest) == 0:
            print(f"  Extraindo {gpkg_name} uma única vez para {os.path.relpath(dest, ROOT)}...")
            z.extract(gpkg_name, RAW_DIR)
            extracted = os.path.join(RAW_DIR, gpkg_name)
            if extracted != dest and os.path.exists(extracted):
                os.replace(extracted, dest)
        return dest


def classify_watercourse(name, km):
    low = (name or "").lower().strip()
    first = low.split()[0] if low else ""
    if first in ("rio", "riozinho") and km >= 65.0:
        return "principal"
    if first in ("rio", "riozinho"):
        return "afluente"
    if first in ("ribeirão", "ribeirãozinho", "ribeião", "igarapé", "arroio", "lajeado"):
        return "ribeirao"
    return "corrego"


def save_json(out_dir, filename, obj):
    os.makedirs(out_dir, exist_ok=True)
    path = os.path.join(out_dir, filename)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, separators=(",", ":"))
    size_kb = os.path.getsize(path) / 1024.0
    print(f"  [ok] {os.path.relpath(path, ROOT)} ({size_kb:.1f} KB)")
    return path


def pick_attr(attrs, candidates, default=""):
    lower_map = {k.lower(): v for k, v in attrs.items()}
    for c in candidates:
        v = lower_map.get(c.lower())
        if v is not None and str(v).strip() != "":
            return str(v).strip()
    return default


# ---------------------------------------------------------------------------
# Loaders for Brazil UFs & Hydrographic Regions
# ---------------------------------------------------------------------------
def load_ufs():
    path = RAW_FILES["uf"]
    if not os.path.exists(path):
        raise FileNotFoundError(
            f"Arquivo não encontrado: {path}\nExecute: python3 scripts/download_brasil.py --only uf"
        )
    ufs = {}
    with zipfile.ZipFile(path) as z:
        shp = find_in_zip(z, ".shp")
        dbf = find_in_zip(z, ".dbf")
        rows = read_dbf(z, dbf, "utf-8")
        for (kind, rings), row in zip(iter_shp(z, shp), rows):
            if kind != "Polygon" or not row:
                continue
            sigla = row.get("SIGLA_UF", "").upper()
            if not sigla:
                continue
            ufs[sigla] = {
                "sigla": sigla,
                "codigo": row.get("CD_UF", ""),
                "nome": row.get("NM_UF", sigla),
                "regiao_geo": row.get("NM_REGIAO", ""),
                "area_km2": round(float(row.get("AREA_KM2") or 0)),
                "raw_rings": rings,
                "bbox": rings_bbox(rings),
            }
    return ufs


def load_regioes_hidrograficas():
    path = RAW_FILES["regioes"]
    if not os.path.exists(path):
        return []
    regioes = []
    with zipfile.ZipFile(path) as z:
        shp = find_in_zip(z, ".shp")
        dbf = find_in_zip(z, ".dbf")
        rows = read_dbf(z, dbf, "utf-8")
        for (kind, rings), row in zip(iter_shp(z, shp), rows):
            if kind != "Polygon" or not row:
                continue
            nome_raw = (row.get("rhi_nm") or "").strip()
            nome = " ".join(w.capitalize() if w.lower() not in ("do", "da", "de", "dos", "das", "e") else w.lower() for w in nome_raw.split())
            no = int(round(float(row.get("rhi_cd") or row.get("id") or len(regioes) + 1)))
            area_km2 = round(float(row.get("rhi_ar_km2") or 0))
            regioes.append({
                "no": no,
                "sigla": (row.get("rhi_sg") or "").strip(),
                "nome": nome,
                "area_km2": area_km2,
                "raw_rings": rings,
                "bbox": rings_bbox(rings),
            })
    regioes.sort(key=lambda r: r["no"])
    return regioes


# ---------------------------------------------------------------------------
# Inspect command
# ---------------------------------------------------------------------------
def cmd_inspect():
    print("=== Inspeção de arquivos em raw_data/ ===\n")
    for key, path in RAW_FILES.items():
        if not os.path.exists(path):
            print(f"[-] {key:<8}: não baixado ({os.path.basename(path)})")
            continue
        size_mb = os.path.getsize(path) / (1024 * 1024)
        print(f"[+] {key:<8}: {os.path.basename(path)} ({size_mb:.1f} MB)")
        if path.endswith(".gpkg"):
            conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
            for tbl, gcol, gtype in gpkg_layers(conn):
                cnt = conn.execute(f'SELECT COUNT(*) FROM "{tbl}"').fetchone()[0]
                cols = [c[1] for c in conn.execute(f'PRAGMA table_info("{tbl}")').fetchall()]
                rtree = gpkg_has_rtree(conn, tbl, gcol)
                print(f"    tabela={tbl} geom={gcol} ({gtype}) rows={cnt} rtree={'sim' if rtree else 'não'}")
                print(f"    colunas={cols[:16]}{'...' if len(cols) > 16 else ''}")
            conn.close()
        elif path.endswith(".zip"):
            with zipfile.ZipFile(path) as z:
                names = z.namelist()
                gpkgs = [n for n in names if n.lower().endswith(".gpkg")]
                dbfs = [n for n in names if n.lower().endswith(".dbf")]
                if gpkgs:
                    print(f"    contém GeoPackage(s): {gpkgs}")
                for d in dbfs[:3]:
                    rows = read_dbf(z, d, "utf-8")
                    sample = next((r for r in rows if r), {})
                    print(f"    DBF {d}: {len(rows)} registros, colunas={list(sample.keys())}")


# ---------------------------------------------------------------------------
# Process Brasil overview -> web/data/br/
# ---------------------------------------------------------------------------
def process_brasil_overview(ufs, regioes, out_dir, bc250_conn=None):
    print(f"\n=== Gerando visão geral do Brasil em {os.path.relpath(out_dir, ROOT)} ===")
    estados_out = []
    for sigla in sorted(ufs.keys()):
        u = ufs[sigla]
        simp = []
        for r in u["raw_rings"]:
            if ring_area_deg2(r) > 0.01:
                sr = dp_simplify(r, 0.04)
                if len(sr) >= 4:
                    simp.append(round_ring(sr, 3))
        x0, y0, x1, y1 = u["bbox"]
        estados_out.append({
            "sigla": u["sigla"],
            "nome": u["nome"],
            "regiao_geo": u["regiao_geo"],
            "area_km2": u["area_km2"],
            "bounds": {"minLon": round(x0, 3), "minLat": round(y0, 3), "maxLon": round(x1, 3), "maxLat": round(y1, 3)},
            "rings": simp,
        })
    save_json(out_dir, "estados.json", estados_out)

    bacias_out = []
    reg_lookup = []
    for reg in regioes:
        simp = []
        largest, max_a = None, -1.0
        for r in reg["raw_rings"]:
            a = ring_area_deg2(r)
            if a > 0.02:
                sr = dp_simplify(r, 0.05)
                if len(sr) >= 4:
                    simp.append(round_ring(sr, 3))
                    if a > max_a:
                        max_a = a
                        largest = sr
        cx = sum(p[0] for p in largest) / len(largest) if largest else -52.0
        cy = sum(p[1] for p in largest) / len(largest) if largest else -14.0
        bacias_out.append({
            "no": reg["no"],
            "sigla": reg["sigla"],
            "nome": reg["nome"],
            "regiao": reg["nome"],
            "area_km2": reg["area_km2"],
            "center": [round(cx, 3), round(cy, 3)],
            "rings": simp,
        })
        if largest:
            reg_lookup.append((reg["no"], reg["nome"], rings_bbox([largest]), largest))
    if bacias_out:
        save_json(out_dir, "bacias.json", bacias_out)

    def lookup_br_regiao(lon, lat):
        for no, nome, (bx0, by0, bx1, by1), ring in reg_lookup:
            if bx0 <= lon <= bx1 and by0 <= lat <= by1 and point_in_ring(lon, lat, ring):
                return no, nome
        # Fallback for coastal/island capitals slightly outside simplified polygon
        best_d2 = float("inf")
        best = (0, "Brasil")
        for no, nome, _, ring in reg_lookup:
            for px, py in ring:
                d2 = (px - lon) ** 2 + (py - lat) ** 2
                if d2 < best_d2:
                    best_d2 = d2
                    best = (no, nome)
        return best

    # State capitals & major named rivers from BC250
    if bc250_conn is not None:
        print("  Extraindo capitais estaduais de BC250 (lml_cidade_p)...")
        capitals = []
        seen_cap = set()
        for kind, pt, attrs in iter_gpkg(bc250_conn, "lml_cidade_p", "geom", select_cols=["nome", "geocodigo"]):
            if kind != "Point" or not pt:
                continue
            geo = str(attrs.get("geocodigo") or "").strip()
            if geo not in STATE_CAPITAL_GEOCODES or geo in seen_cap:
                continue
            seen_cap.add(geo)
            nome = STATE_CAPITAL_GEOCODES[geo]
            b_no, b_nome = lookup_br_regiao(pt[0], pt[1])
            capitals.append({
                "nome": nome,
                "tier": "capital",
                "lon": round(pt[0], 4),
                "lat": round(pt[1], 4),
                "bacia_no": b_no,
                "bacia": b_nome,
                "regiao": b_nome,
            })
        capitals.sort(key=lambda c: c["nome"])
        save_json(out_dir, "cidades.json", capitals)

        print("  Extraindo grandes rios nacionais de BC250 (hid_trecho_drenagem_l)...")
        grouped = defaultdict(list)
        cur = bc250_conn.execute(
            'SELECT geom, nome, regime FROM "hid_trecho_drenagem_l" '
            "WHERE nome IS NOT NULL AND nome != '' AND (nome LIKE 'Rio %' OR nome LIKE 'rio %')"
        )
        for blob, nome, regime in cur:
            kind, lines = parse_gpkg_geom(blob)
            if kind != "PolyLine" or not lines:
                continue
            nm = nome.strip()
            for l in lines:
                if len(l) >= 2:
                    grouped[nm].append(l)

        out_main = []
        for nome, raw_segs in grouped.items():
            # Fast rough length pre-check before merging
            rough_km = sum(line_length_km(s, 0.96) for s in raw_segs)
            if rough_km < 220.0:
                continue
            merged = merge_directed_segments(raw_segs, snap_tol=0.004)
            # Separate spatially distinct homonymous rivers (e.g. Rio Negro AM / MS / PR)
            for comp in split_spatial_components(merged, gap_tol=0.2):
                total_km = sum(line_length_km(m, 0.96) for m in comp)
                if total_km < 220.0:
                    continue
                net_dx = sum(m[-1][0] - m[0][0] for m in comp)
                net_dy = sum(m[-1][1] - m[0][1] for m in comp)
                simp_lines = [round_ring(dp_simplify(m, 0.025), 3) for m in comp if len(m) >= 2]
                simp_lines = [l for l in simp_lines if len(l) >= 2]
                if not simp_lines:
                    continue
                longest = max(simp_lines, key=len)
                mid = longest[len(longest) // 2]
                b_no, b_nome = lookup_br_regiao(mid[0], mid[1])
                out_main.append({
                    "n": nome,
                    "t": "principal",
                    "r": "P",
                    "rg": b_nome,
                    "bn": b_no,
                    "b": b_nome,
                    "km": round(total_km, 1),
                    "dir": cardinal_direction(net_dx, net_dy),
                    "l": simp_lines,
                })
        out_main.sort(key=lambda x: -x["km"])
        save_json(out_dir, "rios_principais.json", out_main)
    else:
        print("  [aviso] bc250_gpkg_2026-03-03.zip não baixado (capitais e rios nacionais pulados).")

    save_json(out_dir, "manifest.json", {
        "scope": "BR",
        "nome": "Brasil",
        "bounds": {"minLon": -74.0, "maxLon": -34.5, "minLat": -34.0, "maxLat": 5.5},
        "cos_lat": round(math.cos(math.radians(-14.2)), 4),
        "estados_count": len(estados_out),
        "regioes_hidrograficas_count": len(bacias_out),
    })


# ---------------------------------------------------------------------------
# Process a single UF -> web/data/uf/<sigla>/
# ---------------------------------------------------------------------------
def process_single_uf(sigla, ufs, regioes, out_dir, bc250_conn=None):
    u = ufs[sigla]
    x0, y0, x1, y1 = u["bbox"]
    mid_lat = (y0 + y1) / 2.0
    cos_lat = math.cos(math.radians(mid_lat))
    print(f"\n=== Processando {u['nome']} ({sigla}) -> {os.path.relpath(out_dir, ROOT)} ===")

    # 1. State boundary
    boundary_rings = []
    poly_lookup = []
    for r in u["raw_rings"]:
        if ring_area_deg2(r) > 0.0005:
            sr = dp_simplify(r, 0.008)
            if len(sr) >= 4:
                boundary_rings.append(round_ring(sr, 4))
                poly_lookup.append((rings_bbox([sr]), sr))

    save_json(out_dir, "boundary.json", {
        "sigla": sigla,
        "nome": u["nome"],
        "regiao_geo": u["regiao_geo"],
        "area_km2": u["area_km2"],
        "bounds": {"minLon": round(x0, 4), "minLat": round(y0, 4), "maxLon": round(x1, 4), "maxLat": round(y1, 4)},
        "cos_lat": round(cos_lat, 4),
        "rings": boundary_rings,
    })

    # 2. Hydrographic Regions intersecting this UF
    bacias_out = []
    bacia_lookup = []
    for reg in regioes:
        if not bbox_intersects(reg["bbox"], u["bbox"]):
            continue
        simp = []
        largest, max_a = None, -1.0
        for r in reg["raw_rings"]:
            rb = rings_bbox([r])
            if not bbox_intersects(rb, u["bbox"]):
                continue
            a = ring_area_deg2(r)
            if a > 0.001:
                sr = dp_simplify(r, 0.015)
                if len(sr) >= 4:
                    simp.append(round_ring(sr, 4))
                    if a > max_a:
                        max_a = a
                        largest = sr
        if simp:
            cx = sum(p[0] for p in largest) / len(largest)
            cy = sum(p[1] for p in largest) / len(largest)
            bacias_out.append({
                "no": reg["no"],
                "nome": reg["nome"],
                "regiao": reg["nome"],
                "area_km2": reg["area_km2"],
                "center": [round(cx, 4), round(cy, 4)],
                "rings": simp,
            })
            bacia_lookup.append((reg["no"], reg["nome"], rings_bbox([largest]), largest))
    if bacias_out:
        save_json(out_dir, "bacias.json", bacias_out)

    def lookup_regiao(lon, lat):
        for no, nome, (bx0, by0, bx1, by1), ring in bacia_lookup:
            if bx0 <= lon <= bx1 and by0 <= lat <= by1 and point_in_ring(lon, lat, ring):
                return no, nome
        if bacias_out:
            return bacias_out[0]["no"], bacias_out[0]["nome"]
        return 0, u["nome"]

    counts = {"principais": 0, "afluentes": 0, "corregos": 0, "massas": 0, "cidades": 0}

    # 3. Named hydrologically-oriented watercourses + cities + floodplains + water bodies from BC250
    if bc250_conn is not None:
        # 3a. Named watercourses from hid_trecho_drenagem_l (with R-Tree bbox!)
        grouped = defaultdict(list)
        for kind, lines, attrs in iter_gpkg(
            bc250_conn, "hid_trecho_drenagem_l", "geom",
            select_cols=["nome", "regime"], bbox=u["bbox"]
        ):
            if kind != "PolyLine" or not lines:
                continue
            nome = (attrs.get("nome") or "").strip()
            if not nome:
                continue
            regime = (attrs.get("regime") or "Permanente").strip() or "Permanente"
            for l in lines:
                if len(l) < 2:
                    continue
                mid = l[len(l) // 2]
                if not point_in_multipolygon(mid[0], mid[1], poly_lookup):
                    if not (
                        point_in_multipolygon(l[0][0], l[0][1], poly_lookup)
                        or point_in_multipolygon(l[-1][0], l[-1][1], poly_lookup)
                    ):
                        continue
                b_no, _ = lookup_regiao(mid[0], mid[1])
                grouped[(nome, b_no)].append((l, regime))

        out_p, out_a, out_c = [], [], []
        for (nome, b_no), seg_items in grouped.items():
            raw_segs = [s[0] for s in seg_items]
            perm_cnt = sum(1 for _, reg in seg_items if reg.lower().startswith("perm"))
            regime_ch = "P" if perm_cnt >= len(seg_items) / 2 else "I"
            merged = merge_directed_segments(raw_segs, snap_tol=0.0015)

            low_first = (nome.lower().split()[0] if nome else "")
            gap_tol = 0.2 if low_first in ("rio", "riozinho") else 0.08
            b_info = next((b for b in bacias_out if b["no"] == b_no), None)
            b_nome = b_info["nome"] if b_info else u["nome"]

            for comp in split_spatial_components(merged, gap_tol=gap_tol):
                total_km = 0.0
                net_dx = 0.0
                net_dy = 0.0
                for m in comp:
                    total_km += line_length_km(m, cos_lat)
                    net_dx += m[-1][0] - m[0][0]
                    net_dy += m[-1][1] - m[0][1]

                tier = classify_watercourse(nome, total_km)
                if tier == "corrego" and total_km < 12.0:
                    continue
                if tier == "ribeirao" and total_km < 8.0:
                    continue
                if tier == "afluente" and total_km < 6.0:
                    continue

                tol = 0.004 if tier == "principal" else (0.006 if tier in ("afluente", "ribeirao") else 0.008)
                digits = 4 if tier == "principal" else 3
                simp_lines = [round_ring(dp_simplify(m, tol), digits) for m in comp if len(m) >= 2]
                simp_lines = [l for l in simp_lines if len(l) >= 2]
                if not simp_lines:
                    continue

                feat = {
                    "n": nome,
                    "t": tier,
                    "r": regime_ch,
                    "rg": b_nome,
                    "bn": b_no,
                    "b": b_nome,
                    "km": round(total_km, 1),
                    "dir": cardinal_direction(net_dx, net_dy),
                    "l": simp_lines,
                }
                if tier == "principal":
                    out_p.append(feat)
                elif tier in ("afluente", "ribeirao"):
                    out_a.append(feat)
                else:
                    out_c.append(feat)

        for arr in (out_p, out_a, out_c):
            arr.sort(key=lambda x: -x["km"])
        save_json(out_dir, "rios_principais.json", out_p)
        save_json(out_dir, "afluentes.json", out_a)
        save_json(out_dir, "corregos.json", out_c)
        counts["principais"], counts["afluentes"], counts["corregos"] = len(out_p), len(out_a), len(out_c)

        # 3b. Cities from lml_cidade_p
        cidades = []
        for kind, pt, attrs in iter_gpkg(bc250_conn, "lml_cidade_p", "geom", select_cols=["nome", "geocodigo"], bbox=u["bbox"]):
            if kind != "Point" or not pt:
                continue
            if not point_in_multipolygon(pt[0], pt[1], poly_lookup):
                continue
            nome = (attrs.get("nome") or "").strip()
            if not nome:
                continue
            geo = str(attrs.get("geocodigo") or "").strip()
            b_no, b_nome = lookup_regiao(pt[0], pt[1])
            tier = "capital" if geo in STATE_CAPITAL_GEOCODES else "municipio"
            cidades.append({
                "nome": nome,
                "tier": tier,
                "lon": round(pt[0], 4),
                "lat": round(pt[1], 4),
                "bacia_no": b_no,
                "bacia": b_nome,
                "regiao": b_nome,
            })
        cidades.sort(key=lambda c: (0 if c["tier"] == "capital" else 1, c["nome"]))
        save_json(out_dir, "cidades.json", cidades)
        counts["cidades"] = len(cidades)

        # 3c. Floodplains from hid_terreno_sujeito_inundacao_a
        alagadas = []
        for kind, rings, _ in iter_gpkg(
            bc250_conn, "hid_terreno_sujeito_inundacao_a", "geom", select_cols=[], bbox=u["bbox"]
        ):
            if kind != "Polygon" or not rings:
                continue
            for r in rings:
                if ring_area_deg2(r) > 0.001:
                    sr = dp_simplify(r, 0.012)
                    if len(sr) >= 4:
                        alagadas.append(round_ring(sr, 3))
        save_json(out_dir, "alagadas.json", {"rings": alagadas})

        # 3d. Water bodies from hid_massa_dagua_a (fast R-Tree, avoids scanning 426MB shapefile 27x!)
        massas = []
        for kind, rings, attrs in iter_gpkg(
            bc250_conn, "hid_massa_dagua_a", "geom",
            select_cols=["nome", "tipomassadagua"], bbox=u["bbox"]
        ):
            if kind != "Polygon" or not rings:
                continue
            simp = []
            for r in rings:
                if ring_area_deg2(r) > 0.0002:
                    sr = dp_simplify(r, 0.004)
                    if len(sr) >= 4:
                        simp.append(round_ring(sr, 4))
            if simp:
                massas.append({
                    "nome": (attrs.get("nome") or "").strip(),
                    "tipo": (attrs.get("tipomassadagua") or "").strip(),
                    "rings": simp,
                })
        save_json(out_dir, "massas_agua.json", massas)
        counts["massas"] = len(massas)
    else:
        print("  [aviso] bc250_gpkg_2026-03-03.zip não baixado (rios, cidades, massas e áreas alagadas pulados).")

    save_json(out_dir, "manifest.json", {
        "scope": sigla,
        "nome": u["nome"],
        "bounds": {"minLon": round(x0, 4), "minLat": round(y0, 4), "maxLon": round(x1, 4), "maxLat": round(y1, 4)},
        "cos_lat": round(cos_lat, 4),
        "counts": counts,
    })


def _format_subbasin_name(river_name, code):
    if not river_name:
        return f"Sub-bacia {code}"
    nm = river_name.strip()
    low = nm.lower()
    for prefix in ("rio ", "riozinho ", "ribeirão ", "ribeirao ", "igarapé ", "igarape ", "arroio ", "córrego ", "corrego ", "riacho ", "lajeado "):
        if low.startswith(prefix):
            rest = nm[len(prefix):].strip()
            rest_low = rest.lower()
            # Keep "Rio de Contas", "Rio das Velhas", "Rio do Peixe" etc. intact
            if prefix == "rio " and rest_low.startswith(("de ", "do ", "da ", "dos ", "das ")):
                return nm
            return rest or nm
    return nm


def load_otto3_subbasins():
    path = RAW_FILES["otto3"]
    if not os.path.exists(path):
        raise FileNotFoundError(f"Arquivo não encontrado: {path}")
    conn = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
    ottos = []
    for kind, rings, attrs in iter_gpkg(conn, "geoft_bho_ach_otto_nivel_03", "wts_gm"):
        if kind != "Polygon" or not rings:
            continue
        code = str(attrs.get("wts_cd_pfafstetterbasin") or "").strip()
        if not code:
            continue
        area = round(float(attrs.get("wts_gm_area") or 0))
        simp_rings = []
        for r in rings:
            if ring_area_deg2(r) > 0.0005:
                sr = dp_simplify(r, 0.015)
                if len(sr) >= 4:
                    simp_rings.append((rings_bbox([sr]), sr))
        if not simp_rings:
            continue
        ottos.append({
            "code": code,
            "no": int(code) if code.isdigit() else code,
            "area_km2": area,
            "rings_bb": simp_rings,
            "bbox": rings_bbox([r for _, r in simp_rings]),
        })
    conn.close()
    return ottos


def enrich_ufs_with_otto3(ufs, regioes, target_ufs):
    """Enrich existing web/data/uf/<sigla>/ datasets with ANA Otto level-3 sub-basins."""
    print("\n=== Carregando sub-bacias Otto nível 3 (ANA/BHO) ===")
    ottos = load_otto3_subbasins()
    print(f"  {len(ottos)} sub-bacias Otto-3 carregadas.")

    # Pre-build simplified lookup for the 12 Hydrographic Regions
    reg_lookup = []
    for reg in regioes:
        simp = []
        for r in reg["raw_rings"]:
            if ring_area_deg2(r) > 0.01:
                sr = dp_simplify(r, 0.025)
                if len(sr) >= 4:
                    simp.append((rings_bbox([sr]), sr))
        if simp:
            reg_lookup.append((reg["no"], reg["nome"], rings_bbox([r for _, r in simp]), simp))

    def lookup_rh(lon, lat, fallback_nome):
        for _, nome, (bx0, by0, bx1, by1), rbb in reg_lookup:
            if bx0 <= lon <= bx1 and by0 <= lat <= by1 and point_in_multipolygon(lon, lat, rbb):
                return nome
        return fallback_nome

    for sigla in target_ufs:
        uf_dir = os.path.join(WEB_DATA, "uf", sigla.lower())
        if not os.path.isdir(uf_dir):
            continue
        u = ufs[sigla]
        u_bbox = u["bbox"]

        # Filter candidate Otto-3 polygons intersecting UF bbox
        cand_ottos = [o for o in ottos if bbox_intersects(o["bbox"], u_bbox)]

        def find_otto(lon, lat):
            for o in cand_ottos:
                bx0, by0, bx1, by1 = o["bbox"]
                if bx0 <= lon <= bx1 and by0 <= lat <= by1 and point_in_multipolygon(lon, lat, o["rings_bb"]):
                    return o
            return None

        # Load existing watercourses & cities
        tier_files = ["rios_principais.json", "afluentes.json", "corregos.json"]
        tier_data = {}
        for fn in tier_files:
            p = os.path.join(uf_dir, fn)
            tier_data[fn] = json.load(open(p, encoding="utf-8")) if os.path.exists(p) else []
        cid_path = os.path.join(uf_dir, "cidades.json")
        cidades = json.load(open(cid_path, encoding="utf-8")) if os.path.exists(cid_path) else []

        # Pass 1: assign each feature & city to an Otto-3 sub-basin
        matched = {}
        feat_otto = {}
        for fn in tier_files:
            for idx, f_item in enumerate(tier_data[fn]):
                lines = f_item.get("l") or []
                if not lines:
                    continue
                longest = max(lines, key=len)
                mid = longest[len(longest) // 2]
                o = find_otto(mid[0], mid[1]) or find_otto(longest[0][0], longest[0][1]) or find_otto(longest[-1][0], longest[-1][1])
                if o is not None:
                    feat_otto[(fn, idx)] = o["code"]
                    entry = matched.setdefault(o["code"], {"otto": o, "rivers": [], "pts": [], "rgs": defaultdict(int)})
                    if fn in ("rios_principais.json", "afluentes.json"):
                        entry["rivers"].append((f_item.get("km", 0), f_item.get("n", "")))
                    entry["pts"].append(mid)
                    if f_item.get("rg"):
                        entry["rgs"][f_item["rg"]] += 1

        cid_otto = {}
        for idx, c in enumerate(cidades):
            o = find_otto(c["lon"], c["lat"])
            if o is not None:
                cid_otto[idx] = o["code"]
                entry = matched.setdefault(o["code"], {"otto": o, "rivers": [], "pts": [], "rgs": defaultdict(int)})
                entry["pts"].append((c["lon"], c["lat"]))
                if c.get("regiao"):
                    entry["rgs"][c["regiao"]] += 1

        if not matched:
            print(f"  [aviso] {sigla}: nenhuma sub-bacia Otto-3 associada, mantendo bacias atuais.")
            continue

        # Build bacias.json entries with UF-interior centers & named after main river
        bacias_out = []
        code_to_info = {}
        for code, info in matched.items():
            o = info["otto"]
            pts = info["pts"]
            cx = sum(p[0] for p in pts) / len(pts)
            cy = sum(p[1] for p in pts) / len(pts)
            fallback_rg = max(info["rgs"].items(), key=lambda kv: kv[1])[0] if info["rgs"] else u["nome"]
            rg_nome = lookup_rh(cx, cy, fallback_rg)
            top_river = max(info["rivers"], key=lambda r: r[0])[1] if info["rivers"] else ""
            b_nome = _format_subbasin_name(top_river, code)

            rings_out = [
                round_ring(sr, 3)
                for rbb, sr in o["rings_bb"]
                if bbox_intersects(rbb, u_bbox)
            ]
            if not rings_out:
                rings_out = [round_ring(sr, 3) for _, sr in o["rings_bb"]]

            b_entry = {
                "no": o["no"],
                "nome": b_nome,
                "regiao": rg_nome,
                "area_km2": o["area_km2"],
                "center": [round(cx, 4), round(cy, 4)],
                "rings": rings_out,
            }
            bacias_out.append(b_entry)
            code_to_info[code] = b_entry

        bacias_out.sort(key=lambda b: (b["regiao"], b["nome"], str(b["no"])))

        def nearest_bacia(lon, lat):
            return min(bacias_out, key=lambda b: (b["center"][0] - lon) ** 2 + (b["center"][1] - lat) ** 2)

        # Pass 2: update watercourses & cities with Otto-3 sub-basin metadata
        for fn in tier_files:
            arr = tier_data[fn]
            for idx, f_item in enumerate(arr):
                code = feat_otto.get((fn, idx))
                if code and code in code_to_info:
                    b_info = code_to_info[code]
                else:
                    lines = f_item.get("l") or []
                    pt = lines[0][0] if lines else (u_bbox[0], u_bbox[1])
                    b_info = nearest_bacia(pt[0], pt[1])
                f_item["bn"] = b_info["no"]
                f_item["b"] = b_info["nome"]
                f_item["rg"] = b_info["regiao"]
            save_json(uf_dir, fn, arr)

        for idx, c in enumerate(cidades):
            code = cid_otto.get(idx)
            b_info = code_to_info[code] if (code and code in code_to_info) else nearest_bacia(c["lon"], c["lat"])
            c["bacia_no"] = b_info["no"]
            c["bacia"] = b_info["nome"]
            c["regiao"] = b_info["regiao"]
        save_json(uf_dir, "cidades.json", cidades)
        save_json(uf_dir, "bacias.json", bacias_out)
        print(f"  [ok] {sigla} ({u['nome']}): {len(bacias_out)} sub-bacias Otto-3")


def main():
    parser = argparse.ArgumentParser(description="Processa bases GIS oficiais do Brasil para web/data/.")
    parser.add_argument("--inspect", action="store_true", help="Inspeciona os arquivos já baixados em raw_data/")
    parser.add_argument("--brasil", action="store_true", help="Gera visão geral do Brasil em web/data/br/")
    parser.add_argument("--uf", nargs="+", help="Sigla(s) de UF para processar (ex: SP MG PR)")
    parser.add_argument("--all-ufs", action="store_true", help="Processa todas as 27 UFs em web/data/uf/<sigla>/")
    parser.add_argument("--enrich-otto3", action="store_true", help="Enriquece web/data/uf/<sigla>/ com sub-bacias Otto nível 3 (ANA/BHO)")
    args = parser.parse_args()

    if args.inspect:
        cmd_inspect()
        return

    if not (args.brasil or args.uf or args.all_ufs or args.enrich_otto3):
        parser.print_help()
        return

    ufs = load_ufs()
    regioes = load_regioes_hidrograficas()

    if args.enrich_otto3 and not (args.brasil or args.all_ufs):
        target_ufs = [s.upper() for s in args.uf] if args.uf else sorted(ufs.keys())
        enrich_ufs_with_otto3(ufs, regioes, target_ufs)
        return

    bc250_gpkg = ensure_bc250_gpkg()
    bc250_conn = sqlite3.connect(f"file:{bc250_gpkg}?mode=ro", uri=True) if bc250_gpkg else None

    try:
        if args.brasil:
            process_brasil_overview(ufs, regioes, os.path.join(WEB_DATA, "br"), bc250_conn=bc250_conn)

        target_ufs = sorted(ufs.keys()) if args.all_ufs else [s.upper() for s in (args.uf or [])]
        for sigla in target_ufs:
            if sigla not in ufs:
                print(f"[erro] UF desconhecida: {sigla} (disponíveis: {', '.join(sorted(ufs.keys()))})")
                continue
            process_single_uf(sigla, ufs, regioes, os.path.join(WEB_DATA, "uf", sigla.lower()), bc250_conn=bc250_conn)

        if args.enrich_otto3 and target_ufs:
            enrich_ufs_with_otto3(ufs, regioes, target_ufs)
    finally:
        if bc250_conn is not None:
            bc250_conn.close()


if __name__ == "__main__":
    main()

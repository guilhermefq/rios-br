#!/usr/bin/env python3
"""
Download official Brazilian hydrography & cartography datasets (ANA/SNIRH + IBGE)
into raw_data/ for processing by scripts/process_brasil.py.

Pure Python (standard library only), supports resuming interrupted downloads.

Usage:
  python3 scripts/download_brasil.py --list
  python3 scripts/download_brasil.py --only uf regioes otto3
  python3 scripts/download_brasil.py --all
"""

import argparse
import os
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(ROOT, "raw_data")

DATASETS = {
    "uf": {
        "filename": "BR_UF_2025.zip",
        "size_mb": 14.8,
        "source": "IBGE Malhas Territoriais 2025",
        "desc": "Contornos oficiais das 27 Unidades da Federação (SIRGAS 2000)",
        "url": "https://geoftp.ibge.gov.br/organizacao_do_territorio/malhas_territoriais/malhas_municipais/municipio_2025/Brasil/BR_UF_2025.zip",
    },
    "regioes": {
        "filename": "SNIRH_RegioesHidrograficas_2020.zip",
        "size_mb": 41.1,
        "source": "ANA / SNIRH",
        "desc": "12 Regiões Hidrográficas oficiais do Brasil (CNRH)",
        "url": "https://metadados.snirh.gov.br/geonetwork/srv/api/records/0574947a-2c5b-48d2-96a4-b07c4702bbab/attachments/SNIRH_RegioesHidrograficas_2020.zip",
    },
    "otto3": {
        "filename": "geoft_bho_ach_otto_nivel_03.gpkg",
        "size_mb": 160.4,
        "source": "ANA / SNIRH (BHO)",
        "desc": "Bacias Hidrográficas Ottocodificadas — Nível 3 (sub-bacias regionais)",
        "url": "https://metadados.snirh.gov.br/files/0c698205-6b59-48dc-8b5e-a58a5dfcc989/geoft_bho_ach_otto_nivel_03.gpkg",
    },
    "otto4": {
        "filename": "geoft_bho_ach_otto_nivel_04.gpkg",
        "size_mb": 340.3,
        "source": "ANA / SNIRH (BHO)",
        "desc": "Bacias Hidrográficas Ottocodificadas — Nível 4 (sub-bacias detalhadas, opcional)",
        "url": "https://metadados.snirh.gov.br/files/0c698205-6b59-48dc-8b5e-a58a5dfcc989/geoft_bho_ach_otto_nivel_04.gpkg",
    },
    "massas": {
        "filename": "geoft_bho_massa_dagua_v2019.zip",
        "size_mb": 426.0,
        "source": "ANA / SNIRH (BHO)",
        "desc": "Massas d'Água do Brasil (lagos, reservatórios, rios largos)",
        "url": "https://metadados.snirh.gov.br/files/7d054e5a-8cc9-403c-9f1a-085fd933610c/geoft_bho_massa_dagua_v2019.zip",
    },
    "bc250": {
        "filename": "bc250_gpkg_2026-03-03.zip",
        "size_mb": 864.0,
        "source": "IBGE BC250 (versão 2025)",
        "desc": "Base Cartográfica Contínua 1:250.000 (sedes municipais, áreas alagadas/várzeas)",
        "url": "https://geoftp.ibge.gov.br/cartas_e_mapas/bases_cartograficas_continuas/bc250/versao2025/geopackage/bc250_gpkg_2026-03-03.zip",
    },
    "cursos": {
        "filename": "geoft_bho_curso_dagua.gpkg",
        "size_mb": 2896.0,
        "source": "ANA / SNIRH (BHO 6)",
        "desc": "Cursos d'Água orientados (montante -> jusante) do Brasil inteiro",
        "url": "https://metadados.snirh.gov.br/files/32e309da-a8c1-443f-90ac-0cd79ce6a33d/geoft_bho_curso_dagua.gpkg",
    },
}

DEFAULT_ESSENTIALS = ["uf", "regioes", "otto3", "massas", "bc250", "cursos"]


def format_mb(nbytes):
    return f"{nbytes / (1024 * 1024):.1f} MB"


def download_file(url, dest_path, label):
    os.makedirs(os.path.dirname(dest_path), exist_ok=True)
    part_path = dest_path + ".part"

    if os.path.exists(dest_path) and os.path.getsize(dest_path) > 0:
        print(f"[ok] {label}: já existe ({format_mb(os.path.getsize(dest_path))})")
        return

    existing = os.path.getsize(part_path) if os.path.exists(part_path) else 0
    headers = {"User-Agent": "rios-br-downloader/1.0"}
    if existing > 0:
        headers["Range"] = f"bytes={existing}-"

    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=60) as resp:
            status = resp.status
            if status == 206:
                mode = "ab"
                total = existing + int(resp.headers.get("Content-Length") or 0)
                print(f"[retomando] {label} a partir de {format_mb(existing)}...")
            else:
                mode = "wb"
                existing = 0
                total = int(resp.headers.get("Content-Length") or 0)
                print(f"[baixando] {label} ({format_mb(total) if total else 'tamanho desconhecido'})...")

            downloaded = existing
            chunk_size = 1024 * 256
            last_pct = -1
            with open(part_path, mode) as out:
                while True:
                    chunk = resp.read(chunk_size)
                    if not chunk:
                        break
                    out.write(chunk)
                    downloaded += len(chunk)
                    if total > 0:
                        pct = int(downloaded * 100 / total)
                        if pct != last_pct:
                            last_pct = pct
                            sys.stdout.write(
                                f"\r  {pct:3d}%  {format_mb(downloaded)} / {format_mb(total)}"
                            )
                            sys.stdout.flush()
            if total > 0:
                sys.stdout.write("\n")
        os.replace(part_path, dest_path)
        print(f"[concluído] {dest_path}")
    except urllib.error.HTTPError as e:
        if e.code == 416 and os.path.exists(part_path):
            os.replace(part_path, dest_path)
            print(f"[ok] {label} já estava completo.")
        else:
            print(f"[erro HTTP {e.code}] {label}: {url}", file=sys.stderr)
            raise


def print_list():
    print(f"Diretório de destino: {RAW_DIR}\n")
    total_ess = 0.0
    for key, meta in DATASETS.items():
        path = os.path.join(RAW_DIR, meta["filename"])
        status = "BAIXADO" if os.path.exists(path) else "pendente"
        tag = "*" if key in DEFAULT_ESSENTIALS else " "
        if key in DEFAULT_ESSENTIALS:
            total_ess += meta["size_mb"]
        print(f" {tag} {key:<8} | {meta['size_mb']:>7.1f} MB | {status:<8} | {meta['source']}")
        print(f"            {meta['desc']}")
        print(f"            {meta['url']}\n")
    print(f"* Conjunto padrão (--essentials): ~{total_ess / 1024:.2f} GB")


def main():
    parser = argparse.ArgumentParser(
        description="Baixa bases GIS oficiais do Brasil (ANA/SNIRH + IBGE) para raw_data/."
    )
    parser.add_argument("--list", action="store_true", help="Lista datasets disponíveis e status local")
    parser.add_argument("--essentials", action="store_true", help="Baixa conjunto padrão (uf, regioes, otto3, massas, bc250, cursos)")
    parser.add_argument("--all", action="store_true", help="Baixa todos os datasets (incluindo otto4)")
    parser.add_argument("--only", nargs="+", choices=list(DATASETS.keys()), help="Baixa apenas os datasets escolhidos")
    args = parser.parse_args()

    if args.list or not (args.essentials or args.all or args.only):
        print_list()
        if not args.list:
            print("Use --essentials, --all ou --only <nomes> para iniciar o download.")
        return

    keys = list(DATASETS.keys()) if args.all else (DEFAULT_ESSENTIALS if args.essentials else args.only)
    for k in keys:
        meta = DATASETS[k]
        dest = os.path.join(RAW_DIR, meta["filename"])
        download_file(meta["url"], dest, f"{k} ({meta['filename']})")


if __name__ == "__main__":
    main()

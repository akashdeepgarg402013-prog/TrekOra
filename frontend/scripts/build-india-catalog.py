"""Build Trackora's name-search shards from the public GeoNames India extract (CC BY 4.0)."""

import argparse
import collections
import csv
import gzip
import json
import pathlib
import tempfile
import unicodedata
import urllib.request
import zipfile

ROOT = pathlib.Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "public" / "india-catalog-v1"
BASE_URL = "https://download.geonames.org/export/dump/"
SHARDS = 96
FEATURED = json.loads((ROOT / "catalog-highlights.json").read_text())
MOODS = {
    "heritage": "FT CSTL PAL RUIN RUINS HSTS MNMT MUS TMB ARCH",
    "devotional": "TMPL SHRN MSTY MSQE CH RLG PGDA",
    "wildlife": "RESW RESN",
    "lakes": "LK LKS LGN",
    "waterfalls": "FLLS FLLSX",
    "beaches": "BCH BCHS",
    "caves": "CAVE CAVS",
}
LABELS = {
    "PPL": "Town or village", "MT": "Mountain", "PK": "Peak", "HLL": "Hill",
    "HLLS": "Hills", "FLLS": "Waterfall", "LGN": "Lagoon", "LK": "Lake",
    "TMPL": "Temple", "FT": "Fort", "PRK": "Park", "RESN": "Nature reserve",
    "RESW": "Wildlife reserve", "ADM1": "State or union territory", "ADM2": "District",
    "PPLA": "State or territory capital", "PPLC": "Capital", "PPLA2": "District seat",
    "PPLX": "Neighbourhood", "PPLQ": "Abandoned settlement", "RSTN": "Railway station",
    "BLDG": "Building", "ISL": "Island", "PPLL": "Locality", "PASS": "Mountain pass",
}


def normalized(value):
    text = unicodedata.normalize("NFKD", value.lower())
    return " ".join("".join(c if c.isalnum() else " " for c in text
                            if not unicodedata.category(c).startswith("M")).split())


def bucket(value):
    result = 0
    for char in normalized(value)[:2]:
        result = (result * 31 + ord(char)) % SHARDS
    return result


def pack(path, data):
    encoded = json.dumps(data, separators=(",", ":"), ensure_ascii=False).encode()
    path.write_bytes(gzip.compress(encoded, compresslevel=8, mtime=0))


def build(source):
    def read(name):
        path = source / name
        if not path.exists():
            urllib.request.urlretrieve(BASE_URL + name, path)
        return path

    admins = {"00": "India"}
    for code, name, _, _ in csv.reader(read("admin1CodesASCII.txt").open(), delimiter="\t"):
        if code.startswith("IN."):
            admins[code[3:]] = name
    admins["01"] = "Andaman and Nicobar Islands"
    state_names = sorted(set(admins.values()))
    labels = {}
    for row in csv.reader(read("featureCodes_en.txt").open(), delimiter="\t"):
        if row and "." in row[0]:
            code = row[0].split(".", 1)[1]
            labels[code] = LABELS.get(code, row[1][:1].upper() + row[1][1:]) if row[1] else "Place"
    codes = sorted(labels)
    codes.append("")
    feature_index = {code: i for i, code in enumerate(codes)}
    state_index = {key: state_names.index(name) for key, name in admins.items()}
    for key, merged in [("04", "52"), ("06", "52"), ("32", "33"), ("2", "02")]:
        state_index[key] = state_index[merged]
    code_moods = {code: [m for m, values in MOODS.items() if code in values.split()] for code in codes}

    OUTPUT.mkdir(parents=True, exist_ok=True)
    shards = [[] for _ in range(SHARDS)]
    ids = {}
    featured = []
    regional_best = {}
    total = 0
    with zipfile.ZipFile(read("IN.zip")).open("IN.txt") as f:
        for line in f:
            r = line.decode().rstrip("\r\n").split("\t")
            if r[8] != "IN" or not r[1]:
                continue
            key, name, code = r[0], r[1], r[7]
            lat, lon = float(r[4]), float(r[5])
            geoid, pop = int(key), int(r[14] or 0)
            state = state_index.get(r[10], state_index["00"])
            typ = feature_index.get(code, feature_index[""])
            index = bucket(name)
            # Data is stored once. Prefixes select download shards; ids select the same shards for permanent links.
            block, offset = divmod(geoid, 100000)
            if block not in ids:
                ids[block] = bytearray(100000)
            ids[block][offset] = index + 1
            row = [geoid, name, round(lat * 100000), round(lon * 100000), state, typ]
            selected = key in FEATURED or code in ("ADM1","PPLC","PPLA","PPLA2") or pop >= 10000 or code_moods.get(code)
            score = (int(key in FEATURED), int(code in ("PPLC","PPLA")), min(pop, 100000000),
                     int(bool(code_moods.get(code))), int(r[6] == "P"))
            if selected:
                # Keep alternative local-language names and common exonyms on the browse index.
                aliases = list(dict.fromkeys(a for a in [r[2], *r[3].split(",")] if a and a != name and len(a) <= 70))
                if aliases:
                    row.append(aliases[:120])
                featured.append((score, row))
            elif state not in regional_best or score > regional_best[state][0]:
                regional_best[state] = (score, row)
            shards[index].append((score, row))
            total += 1
    known_states = {r[4] for _, r in featured}
    featured.extend(v for state, v in regional_best.items() if state not in known_states)
    featured_order = {int(k): i for i, k in enumerate(FEATURED)}
    featured.sort(key=lambda pair: (featured_order.get(pair[1][0], 1000), *(-k for k in pair[0]), pair[1][1]))
    pack(OUTPUT / "browse.pack", [r for _, r in featured])
    for i, group in enumerate(shards):
        group.sort(key=lambda pair: tuple(-v for v in pair[0]))
        # Alternate names are already in the browse index. Keep the nationwide shards lean.
        pack(OUTPUT / f"names-{i}.pack", [r[:6] for _, r in group])
    for block, data in ids.items():
        (OUTPUT / f"ids-{block}.pack").write_bytes(gzip.compress(data, compresslevel=9, mtime=0))
    meta = {"states": state_names, "features": [[LABELS.get(c, labels.get(c, "Place")), code_moods[c]] for c in codes],
            "records": total, "browse": len(featured), "blocks": sorted(ids), "shards": SHARDS}
    (ROOT / "catalog-index.json").write_text(json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"{total:,} national places; {len(featured):,} in browse; {len(known_states - {state_index['00']})} states and territories.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", type=pathlib.Path, help="Directory containing GeoNames source files; missing files are downloaded.")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as working:
        build(args.source or pathlib.Path(working))

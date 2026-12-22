#!/usr/bin/env python3
"""Build the stored gearbox demos the Library opens at once (D0 of 20 Dec 2026).

Every number in demos/gearbox/ comes from the solver named on the command line; nothing is typed by hand.
For each demo this script calls the deterministic gearbox solver exactly as the Studio does:

  POST /generate-variants   with the body the Studio's gearbox reader (parseText) makes from the demo sentence
  POST /generate-assembly   for every variant, then downloads each part STL, the A3 drawings (SVG) and the BOM CSV

and writes demos/gearbox/<id>/variants.json, v<i>/assembly.json and the downloaded files. The download URLs inside
assembly.json are rewritten to paths relative to the demo folder, so the Studio serves them from GitHub Pages.

    python3 tools/make-gearbox-demos.py --solver http://localhost:8000

Run it again after a solver change and commit the result; manifest.json records the solver version, git SHA (if
given) and the date, and the Studio shows them next to the demo.
"""
import argparse
import datetime
import json
import os
import shutil
import urllib.request

# Same sentences as STARTERS in index.html; the bodies are what parseText reads from them (15 hp -> 11.186 kW).
DEMOS = [
    # 22 Dec 2026: the sentence names the VTOL use, so the reader sends application aerospace (solver #208: ground
    # gears, AGMA Q_v 10 by default) - the same body the Studio's reader makes from this sentence
    {"id": "vtol-actuator", "title": "VTOL actuator", "sentence": "VTOL actuator gearbox 15 kW, 6000 rpm input, ratio 8:1, envelope 200 x 200 x 150 mm",
     "body": {"power_kw": 15, "input_rpm": 6000, "gear_ratio": 8, "envelope_width": 200, "envelope_height": 200, "envelope_depth": 150,
              "application": "aerospace"}},
    {"id": "demo-reducer", "title": "Demo reducer", "sentence": "reducer 15 hp, rasio 8, muat 20x20x15 cm",
     "body": {"power_kw": 11.186, "gear_ratio": 8, "envelope_width": 200, "envelope_height": 200, "envelope_depth": 150}},
]
ASM_KEYS = ("design", "kinematics", "shaft", "housing_params", "materials")


def post(base, path, body):
    req = urllib.request.Request(base + path, data=json.dumps(body).encode(), headers={"content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=600) as r:
        return json.load(r)


def fetch(base, url, dest):
    full = url if url.startswith("http") else base + url
    with urllib.request.urlopen(full, timeout=300) as r, open(dest, "wb") as f:
        shutil.copyfileobj(r, f)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--solver", required=True, help="solver base URL, e.g. http://localhost:8000")
    ap.add_argument("--sha", default="", help="solver git SHA, recorded in the manifest")
    ap.add_argument("--out", default=os.path.join(os.path.dirname(__file__), "..", "demos", "gearbox"))
    a = ap.parse_args()
    base, out = a.solver.rstrip("/"), os.path.abspath(a.out)
    shutil.rmtree(out, ignore_errors=True)
    manifest = {"made": datetime.date.today().isoformat(), "solver_sha": a.sha, "demos": []}
    for demo in DEMOS:
        d_dir = os.path.join(out, demo["id"])
        os.makedirs(d_dir)
        res = post(base, "/generate-variants", demo["body"])
        manifest["solver_version"] = res.get("solver_version")
        with open(os.path.join(d_dir, "variants.json"), "w") as f:
            json.dump(res, f)
        geo = []
        for i, v in enumerate(res.get("variants") or []):
            v_dir = os.path.join(d_dir, f"v{i}")
            os.makedirs(v_dir)
            asm = post(base, "/generate-assembly", {k: v.get(k) for k in ASM_KEYS})
            for j, p in enumerate(asm.get("parts") or []):
                name = f"part{j:02d}.stl"
                fetch(base, p["download_url"], os.path.join(v_dir, name))
                p["download_url"] = f"v{i}/{name}"
            for j, dw in enumerate(asm.get("drawings") or []):
                if isinstance(dw, dict) and dw.get("download_url"):
                    name = f"drawing{j}.svg"
                    fetch(base, dw["download_url"], os.path.join(v_dir, name))
                    dw["download_url"] = f"v{i}/{name}"
            if isinstance(asm.get("bom_csv"), dict) and asm["bom_csv"].get("download_url"):
                fetch(base, asm["bom_csv"]["download_url"], os.path.join(v_dir, "bom.csv"))
                asm["bom_csv"]["download_url"] = f"v{i}/bom.csv"
            if isinstance(asm.get("combined"), dict):
                asm["combined"].pop("download_url", None)        # one merged STL is not stored; the parts are
            asm.pop("step", None)                                # STEP is made live (?step=1), never stored
            with open(os.path.join(v_dir, "assembly.json"), "w") as f:
                json.dump(asm, f)
            geo.append(len(asm.get("parts") or []))
        manifest["demos"].append({"id": demo["id"], "title": demo["title"], "sentence": demo["sentence"], "body": demo["body"],
                                  "variants": len(res.get("variants") or []), "parts_per_variant": geo})
        print(demo["id"], "variants", len(res.get("variants") or []), "parts", geo)
    with open(os.path.join(out, "manifest.json"), "w") as f:
        json.dump(manifest, f, indent=1)


if __name__ == "__main__":
    main()

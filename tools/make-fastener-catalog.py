#!/usr/bin/env python3
"""Write kernel/fastener-catalog.json: the solver's own fastener catalog, for the Studio to use when the engine is
unreachable (manual path, 20 Dec 2026). Nothing here is typed by hand: every size is physics.catalog.fastener(size)
from the solver repo, exactly what GET /catalog/fastener?size= answers, with its sources.

    python3 tools/make-fastener-catalog.py --solver-repo ../idris-ai --sha <solver git sha>
"""
import argparse
import datetime
import json
import os
import sys

ap = argparse.ArgumentParser()
ap.add_argument("--solver-repo", required=True)
ap.add_argument("--sha", default="")
a = ap.parse_args()
sys.path.insert(0, os.path.abspath(a.solver_repo))
from physics import catalog  # noqa: E402

out = {"made": datetime.date.today().isoformat(), "solver_sha": a.sha,
       "note": "copy of the solver catalog (physics/catalog.py); GET /catalog/fastener wins when the engine answers",
       "sources": catalog.SOURCES, "sizes": {k: catalog.fastener(k) for k in catalog.METRIC}}
dest = os.path.join(os.path.dirname(__file__), "..", "kernel", "fastener-catalog.json")
with open(dest, "w") as f:
    json.dump(out, f, separators=(",", ":"))
print(len(out["sizes"]), "sizes ->", os.path.abspath(dest))

#!/usr/bin/env python3
"""Turn one or more results.json files into a markdown comparison table.

Usage: python3 report.py label1=path/to/results.json [label2=...] > report.md
"""
import json, sys
from collections import defaultdict

runs = [(a.split("=", 1)[0], json.load(open(a.split("=", 1)[1]))) for a in sys.argv[1:]]
models = sorted({r["model"] for _, rs in runs for r in rs})
ids = [r["id"] for r in runs[0][1] if r["model"] == runs[0][1][0]["model"]]


def verdict(r):
    if r is None:
        return "—"
    if r["db_ok"] is None:  # read-only: every expected tool has at least one successful call
        from scenarios import SCENARIOS
        expected = next(s["expect_tools"] for s in SCENARIOS if s["id"] == r["id"])
        ok = all(r["calls"].count(t) > sum(1 for e in r["errors"] if e["tool"] == t) for t in expected)
        return "✅" if ok else "❌"
    return "✅" if r["db_ok"] else "❌"


print("| Scénario | " + " | ".join(f"{m.replace('claude-', '')} ({lbl})" for lbl, _ in runs for m in models) + " |")
print("|---|" + "---|" * (len(runs) * len(models)))
idx = {(lbl, r["model"], r["id"]): r for lbl, rs in runs for r in rs}
for i in ids:
    print(f"| {i} | " + " | ".join(verdict(idx.get((lbl, m, i))) for lbl, _ in runs for m in models) + " |")

print()
print("| Run | Modèle | Réussis | Appels d'outils | Erreurs d'outils | Coût ($) | Durée (s) |")
print("|---|---|---|---|---|---|---|")
for lbl, rs in runs:
    agg = defaultdict(lambda: [0, 0, 0, 0, 0.0, 0])
    for r in rs:
        a = agg[r["model"]]
        a[0] += verdict(r) == "✅"; a[1] += 1; a[2] += len(r["calls"]); a[3] += len(r["errors"])
        a[4] += r.get("total_cost_usd") or 0; a[5] += r["seconds"]
    for m, a in agg.items():
        print(f"| {lbl} | {m} | {a[0]}/{a[1]} | {a[2]} | {a[3]} | {a[4]:.2f} | {a[5]} |")

#!/usr/bin/env python3
"""Run the MCP user-flow scenarios through headless Claude (`claude -p`) and grade them.

For each model: reset the database, seed it (seed.py), then run every scenario as the persona it
names, with the matching end-user skill (skills/koval-athlete|koval-coach) installed as a project
skill, only the Koval MCP server connected and no shell/file-writing tools. Each run is graded on
the database state (scenarios.py checks) plus the tools it called and the errors it hit.

Usage:
  JWT_SECRET=... python3 run_eval.py --models haiku sonnet [--only A1,C2] [--out results]
"""
import argparse, json, os, re, shutil, subprocess, sys, time
from pymongo import MongoClient

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from scenarios import SCENARIOS  # noqa: E402

ap = argparse.ArgumentParser()
ap.add_argument("--models", nargs="+", default=["haiku", "sonnet"])
ap.add_argument("--only", default="")
ap.add_argument("--out", default=os.path.join(HERE, "results"))
ap.add_argument("--api", default="http://localhost:8080")
ap.add_argument("--mongo", default="mongodb://localhost:27017")
ap.add_argument("--db", default="training-planner")
ap.add_argument("--no-reset", action="store_true")
ap.add_argument("--tag", default="", help="extra persona-id suffix, so repeated runs on one backend never reuse ids")
args = ap.parse_args()
os.makedirs(args.out, exist_ok=True)
TOKENS = os.path.join(HERE, "tokens.json" if args.db == "training-planner" else f"tokens-{args.db}.json")
only = {x.strip() for x in args.only.split(",") if x.strip()}
mongo = MongoClient(args.mongo)


def reset_and_seed(suffix):
    mongo.drop_database(args.db)
    subprocess.run([sys.executable, os.path.join(HERE, "seed.py"), "--api", args.api, "--mongo", args.mongo, "--db", args.db, "--suffix=" + suffix],
                   check=True)
    time.sleep(1)


def workdir(persona, skill, token, tag):
    d = os.path.join(args.out, "work", f"{tag}-{persona}")
    shutil.rmtree(d, ignore_errors=True)
    os.makedirs(os.path.join(d, ".claude", "skills"))
    dest = os.path.join(d, ".claude", "skills", skill)
    shutil.copytree(os.path.join(REPO, "skills", skill), dest)
    # same layout as skills/package-skills.mjs: _shared/ is merged into every bundle
    shutil.copytree(os.path.join(REPO, "skills", "_shared"), dest, dirs_exist_ok=True)
    cfg = {"mcpServers": {"koval": {"type": "http", "url": f"{args.api}/mcp/sse",
                                    "headers": {"Authorization": f"Bearer {token}"}}}}
    json.dump(cfg, open(os.path.join(d, "mcp.json"), "w"))
    return d


def run(model, sc, ctx):
    tag = f"{model}-{sc['id']}"
    d = workdir(sc["persona"], sc["skill"], ctx[sc["persona"]]["mcp"], tag)
    cmd = ["claude", "-p", sc["prompt"], "--model", model, "--output-format", "stream-json", "--verbose",
           "--mcp-config", "mcp.json", "--strict-mcp-config", "--setting-sources", "project",
           "--max-turns", str(sc.get("max_turns", 40)), "--no-session-persistence",
           "--permission-mode", "dontAsk",
           "--allowedTools", "mcp__koval", "Skill", "Read",
           "--disallowedTools", "Bash", "Write", "Edit", "WebSearch", "WebFetch", "Task", "Agent", "NotebookEdit"]
    t0 = time.time()
    p = subprocess.run(cmd, cwd=d, capture_output=True, text=True, stdin=subprocess.DEVNULL, timeout=1500)
    elapsed = time.time() - t0
    open(os.path.join(args.out, f"{tag}.jsonl"), "w").write(p.stdout)
    calls, errors, final, meta, pending = [], [], "", {}, {}
    for line in p.stdout.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if ev.get("type") == "assistant":
            for c in ev["message"].get("content", []):
                if c.get("type") == "tool_use":
                    name = c["name"].replace("mcp__koval__", "")
                    calls.append(name)
                    pending[c["id"]] = (name, c.get("input"))
        elif ev.get("type") == "user":
            for c in ev["message"].get("content", []) if isinstance(ev["message"].get("content"), list) else []:
                if c.get("type") == "tool_result":
                    txt = c.get("content")
                    txt = " ".join(x.get("text", "") for x in txt) if isinstance(txt, list) else str(txt)
                    if c.get("is_error") or re.match(r'^\s*"?(Error|error)\b', txt):
                        name, inp = pending.get(c["tool_use_id"], ("?", None))
                        errors.append({"tool": name, "input": inp, "error": txt[:400]})
        elif ev.get("type") == "result":
            final = ev.get("result") or ""
            meta = {k: ev.get(k) for k in ("num_turns", "total_cost_usd", "subtype", "is_error")}
    try:
        ok, detail = sc["check"](mongo[args.db], ctx)
    except Exception as e:  # a check crashing is a failed flow, not a harness crash
        ok, detail = False, f"check error: {e!r}"
    missing = [t for t in sc["expect_tools"] if t not in calls]
    rec = dict(model=model, id=sc["id"], persona=sc["persona"], db_ok=ok, db_detail=detail,
               missing_tools=missing, calls=calls, errors=errors, final=final, seconds=round(elapsed),
               limitation=sc.get("limitation", False), stderr=p.stderr[-500:], **meta)
    print(f"[{model}] {sc['id']}: db_ok={ok} ({detail}) missing={missing} calls={len(calls)} "
          f"errors={len(errors)} turns={meta.get('num_turns')} ${meta.get('total_cost_usd')} {round(elapsed)}s",
          flush=True)
    return rec


results = []
for model in args.models:
    if not args.no_reset:
        reset_and_seed("-" + model.replace("claude-", "").replace("-", "") + args.tag)
    ctx = json.load(open(TOKENS))
    for sc in SCENARIOS:
        if only and sc["id"].split("-")[0] not in only and sc["id"] not in only:
            continue
        results.append(run(model, sc, ctx))
        json.dump(results, open(os.path.join(args.out, "results.json"), "w"), indent=1, ensure_ascii=False)
print("done ->", os.path.join(args.out, "results.json"))

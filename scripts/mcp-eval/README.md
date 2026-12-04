# MCP headless evaluation

Checks that the Koval MCP server works end to end and that small models can drive it, by running
real user flows through headless Claude (`claude -p`) and grading them on the database state.

| File | Purpose |
|---|---|
| `seed.py` | Creates the personas (athlete Alice, athlete Bob, coach Claire), an MCP OAuth client, the coach↔athlete links, a club with two upcoming sessions and six weeks of history. Mints session and MCP JWTs into `tokens*.json`. |
| `smoke_tools.py` | Calls **every** MCP tool once over JSON-RPC, no model, omitting optional arguments. Fails on any error and lists tools never called. |
| `scenarios.py` | 16 user flows (7 athlete, 4 coach, 5 club) with a Mongo check each. |
| `run_eval.py` | Runs the scenarios with `claude -p` per model: only the Koval MCP server, the matching end-user skill installed as a project skill (`skills/koval-*` + `_shared/`), no shell or file writes. Saves transcripts (`*.jsonl`) and `results.json`. |
| `report.py` | Markdown comparison of one or more `results.json`. |

## Run it

Needs MongoDB on `localhost:27017` and the backend built with JDK 25.

```bash
export JWT_SECRET=$(openssl rand -hex 32)
# backend (any non-empty value for the provider secrets; nothing calls them)
JWT_SECRET=$JWT_SECRET ANTHROPIC_API_KEY=x ALLOWED_ORIGINS=http://localhost:4200 \
STRAVA_CLIENT_ID=x STRAVA_CLIENT_SECRET=x STRAVA_REDIRECT_URI=http://localhost/x \
GOOGLE_CLIENT_ID=x GOOGLE_CLIENT_SECRET=x GOOGLE_REDIRECT_URI=http://localhost/x \
ADMIN_SECRET=x FIREBASE_PROJECT_ID=x java -jar backend/target/training-planner-backend-*.jar &

cd scripts/mcp-eval
pip install pymongo pyjwt requests
python3 seed.py && python3 smoke_tools.py                 # every tool, no model
python3 run_eval.py --models claude-haiku-5-5 claude-sonnet-5-5 --out results
python3 report.py run=results/results.json
```

`run_eval.py` drops and reseeds the database before each model (`--db` picks another database,
`--api` another backend, `--only A1,K2` a subset). Scenario dates assume "today" is
2026-12-04; the prompts say so explicitly.

Tokens are signed with your local `JWT_SECRET` and only work against your local backend;
`tokens*.json` and `results/` are git-ignored.

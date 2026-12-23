# Caralays

Caralays helps an eyewear store associate catch a bad offer and find a frame the customer can actually buy. It compares size, color, shape, budget and delivery against stock records. Every outcome is advisory. The app never orders a product, approves a prescription, executes payment or modifies live inventory.

## Run on Windows

Use Python 3.11 and Node.js 24. From the project root, set up the Python environment once:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
```

Start the app with `.\start.ps1` and open [localhost:5173](http://localhost:5173). The launcher installs missing client dependencies and builds the UI. A fresh checkout includes five fictional conversations and 240 synthetic frame variants. The demo works without model downloads or API keys.

For hot reload, run these in separate terminals instead of `.\start.ps1`:

```powershell
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8735 --reload
npm.cmd --prefix client run dev
```

Vite proxies `/api` to **8735**. Stop an existing server on `8735` (or `5173`) with:

```powershell
Get-NetTCPConnection -LocalPort 8735 -State Listen -ErrorAction SilentlyContinue |
  ForEach-Object { Stop-Process -Id $_.OwningProcess -Force }
```

## Optional local models

For voice, install the extra dependencies and cache Whisper Tiny once:

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-voice.txt
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('tiny', device='cpu', compute_type='int8')"
```

Recording requires **explicit speaker consent** in the UI (or `consent=true` / `X-Recording-Consent: true` on `POST /api/speech`). Missing consent returns `403`. Hands-free mode sends segments locally at pauses or after 12 seconds (up to three minutes). Stop to switch between customer and associate.

For language assistance, run Ollama on loopback and pull `qwen3:0.6b` (`ollama pull qwen3:0.6b`). Toggle the local model checkbox for new turns. Rules always control the final offer guard.

## Governance, stock & privacy controls

- **Stock provider (`server/repositories/stock.py`):** Checks `server/private/stock.sqlite3` with fallback to simulated CRC32 catalog stock. `POST /api/offer` rechecks freshness (`CARALAYS_STOCK_MAX_AGE_SECONDS`, default `900`). Zero, missing or stale stock is blocked — never turned into a promise.
- **Manager approvals (`server/repositories/approvals.py`, `/api/approvals`):** Bound to frame, catalog price, discount, needs hash and `POLICY_VERSION` (`policy-v2`). Associates cannot approve their own requests (`403`). Any edit invalidates verification (`valid: false`).
- **Role auth & access logs (`server/services/auth.py`, `server/repositories/audit.py`):** Configure bearer tokens via `CARALAYS_TOKENS_JSON` (or `CARALAYS_ASSOCIATE_TOKEN`, `CARALAYS_MANAGER_TOKEN`, `CARALAYS_REVIEWER_TOKEN`). Set `CARALAYS_REQUIRE_AUTH=1` for shared deployments to require bearer auth on `/api/transcripts/{key}`, `/api/replay` and deletion routes. `/api/audit` and `/api/privacy/purge` require `manager`/`reviewer` tokens. Access logs record metadata only — never raw audio or transcript text.
- **Durable replay (`server/repositories/replay.py`, `/api/replay`):** Stores minimal decision metadata (event ID, rule/model versions, timestamps — no raw audio) in `server/private/replay.sqlite3`. Survives restarts and supports per-event, per-session and retention-based deletion (`POST /api/privacy/purge`).
- **Speaker separation interface (`server/services/diarization.py`):** Low-confidence turns fall back to `Uncertain` (manual switch) so staff quotes never silently overwrite a customer limit.

## Evaluation & reproducible proof

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests
.\.venv\Scripts\python.exe -m scripts.evaluate
.\.venv\Scripts\python.exe -m scripts.benchmark
.\.venv\Scripts\python.exe -m scripts.benchmark --model
.\.venv\Scripts\python.exe -m scripts.benchmark --compare --split val
.\.venv\Scripts\python.exe -m scripts.proof --out server/private/proof.json
.\.venv\Scripts\python.exe -m scripts.pilot_report --unaided path/to/unaided.json --assisted path/to/assisted.json
npm.cmd --prefix client run lint
.\start.ps1 -BuildOnly
```

- Practice reviews save to `server/private/reviews.sqlite3` with deterministic **60 / 20 / 20** (`dev` / `val` / `final`) splits, `acceptable_actions`, `disallowed_offers`, `evidence`, `reviewer`, and explicit numerators/denominators for next-action accuracy, missed invalid actions, false blocks, hallucinations and omissions.
- Keep `final` untouched during tuning. Unlabelled cases are excluded from accuracy calculations.
- Private data (`server/private/`, `docx/`, `.sqlite3`, `.wav`, `.webm`, `.env*`) is excluded from Git and Vercel.

## Structure

- `client/src` — React views, Governance panel (in-memory bearer token), consent-gated microphone capture, saved replay UI with opt-in aggregate summary, accessible frame descriptions, review queue and checks.
- `server/controllers` — HTTP routes (`consultations.py`, `audio.py`, `governance.py`).
- `server/models` — Pydantic schemas for consultations, reviews and governance.
- `server/services` — extraction, context, guards, recovery, auth, diarization, speech, language and validation.
- `server/repositories` — catalog, stock provider, approvals, audit log, durable replay and local reviews.
- `scripts` — data import, evaluation, benchmark (`--reviews` / `--compare`), proof generator and pilot comparison.
- `tests` — unit and API tests covering rules, context, voice consent, stock freshness, approvals, auth, replay, reviews and diarization.

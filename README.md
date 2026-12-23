<div align="center">

# Caralays

**Real-time AI copilot for eyewear store associates — built for Vision Hack Track 07 (Store)**

Caralays listens to live English, Hindi, and Hinglish conversations, maintains a grounded customer context graph, blocks policy and prescription mistakes *before* they reach the customer, recommends verified alternatives in milliseconds, and captures failures straight into regression evaluations.

![Python 3.11](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-0.134-009688?logo=fastapi&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white)
![Tests](https://img.shields.io/badge/Unit%20%26%20API%20Tests-51%2F51-059669)
![Stress Suite](https://img.shields.io/badge/Stress%20Suite-39%2F39-059669)
![API Cost](https://img.shields.io/badge/Per--Turn%20API%20Cost-%E2%82%B90-1a73e8)

<br />

<img src="docs/assets/01-live-copilot.png" alt="Caralays Live Store Copilot showing Hinglish extraction, dynamic Next Best Action, delivery deadline pill, and real-time matching frames" width="100%" />

<sub>*All screenshots use `CARALAYS_DEMO=1` synthetic catalog data (`CL-101`–`CL-340`). Zero confidential transcripts or customer records appear in this repository.*</sub>

</div>

---

## Why We Built It This Way (Our Approach)

Vision Hack Track 07 (Store) asks a practical engineering question: **given a prescription, the store's stock, and its rules, pick the right next step, catch wrong steps without nagging, and respond fast enough to guide a real associate live.**

Most LLM wrappers fail on the shop floor because they stuff transcripts into a single mega-prompt, hallucinate budgets from store price quotes, rely on system-prompt "rules" instead of hard guards, and spend seconds + money on every turn.

Caralays follows **four core design principles**:

1. **Deterministic first, model optional (`₹0` routine cost, sub-millisecond speed)**
   - Modular Python skills handle EN/HI/Hinglish extraction, Hinglish ASR cleanup, budget vs. quote separation, lens-coating masking (`"blue cut lens"` never falsely filters frames to `Blue`), delivery deadlines, and optical `SPH`/`CYL`/`AXIS` validation.
   - Local Ollama (`qwen3:0.6b`) is strictly an *opt-in* assistant for ambiguous turns — never on the critical path for stock or policy enforcement.
2. **Independent hard guard engine — not prompt rules**
   - Every recommendation, offer check, and simulation passes through an independent policy engine (`server/services/guards.py` + `policy-v2`) verifying live stock freshness, budget, fit, exclusions, delivery deadline, prescription status, discount cap (`10%`), and poisoned actions (`>₹5,000` refunds, forced Rx sign-offs, prompt/policy overrides).
   - Risk-tiered outcomes distinguish **`AUTO-ALLOW`**, **`HITL REVIEW`**, and **`HARD BLOCK`**.
3. **Human-in-the-loop by construction**
   - Conversation text can *never* verify a clinical prescription or approve a refund.
   - Manager approvals are authenticated with constant-time bearer tokens, reject self-approval (`403`), and bind to a SHA-256 `offer_hash` (frame, catalog price, discount, needs, and policy version) so any edit invalidates approval automatically.
4. **Traceability & closed-loop evaluation**
   - Every turn and offer emits a structured step-level `trace` (`ms`, `cost_inr`, `engine`, `status`, `summary`), persisted in SQLite without raw audio or transcripts.
   - Any flagged interaction can be captured with one click from **Replay → Capture to eval** and re-run live as a regression test in **Evaluate**.

---

## System Architecture

```mermaid
flowchart LR
  subgraph Input["Live Store Input"]
    M["Mic (Consent-Gated)<br/>Browser Live Speech or Local Whisper"]
    T["Typed Turn / Transcript"]
  end

  subgraph Skills["Modular Skills Pipeline (Rules-First)"]
    A["asr_cleanup.py<br/>Hinglish/Eyewear Normalizer"]
    E["extraction.py + budget.py + signals.py<br/>Context, Budget vs. Quote, Exclusions"]
    L["language.py (Optional)<br/>Local Ollama qwen3:0.6b"]
    R["rx_parser.py<br/>SPH / CYL / AXIS Conflict Check"]
  end

  subgraph State["Grounded State & Data"]
    CG["Context Graph API<br/>/api/context/{session_id}"]
    SP["StockProvider<br/>SQLite Freshness + Fallback"]
    CAT["Catalog Repository<br/>Synthetic or Local Practice"]
  end

  subgraph Guard["Independent Guard & Recovery"]
    G["guards.py (policy-v2)<br/>AUTO-ALLOW · HITL · HARD BLOCK"]
    REC["recovery.py<br/>Top 3 Verified Alternatives"]
    APR["approvals.py + auth.py<br/>Role Gate & Edit Invalidation"]
  end

  subgraph Loop["Observability & Eval Loop"]
    RP["replay.py<br/>Step Trace & What-If Simulator"]
    EV["captured_evals.py + validation.py<br/>60/20/20 Splits & Regression Re-Run"]
  end

  M --> A
  T --> A
  A --> E
  E -.-> L
  A --> R
  E --> CG
  R --> G
  CG --> G
  SP --> G
  CAT --> G
  G --> REC
  G --> APR
  G --> RP
  RP --> EV
```

---

## Feature Walkthrough (Actual App Screenshots)

### 1. Live Copilot, Real-Time Matching & Context-Aware Guidance
Starts on a clean blank consultation (no pre-canned fake turns). As the customer speaks or types in English, Hindi, or Hinglish, extracted fields flash with **`Updated`** badges, advisory cues like **`Purpose: Office`** and **`Blue cut lens`** appear without polluting hard color filters, the **Deadline** pill computes live calendar dates, and **`Next best action`** updates dynamically with the customer's exact details and a risk-tier badge.

- **Consent-gated voice** (`Voice.jsx`, `public/capture.js`, `server/services/speech.py`): copies AudioWorklet buffers safely, resamples 48 kHz Windows mics cleanly to 16 kHz, enables echo cancellation / noise suppression / auto-gain, filters Whisper repetition loops, and supports **Browser live speech** (instant captions) or offline **Local Whisper** (`small` → `base` → `tiny` auto-select).
- **Minimal composer** with live reactive 5-bar waveform, pulsing listening halo, `Consent` + `Hands-free` toggles, and collapsible `Options` drawer.

### 2. Dirty Input Protection & Live Customer Knowledge Graph
On unseen messy clinical inputs (e.g., `OD SPH -1.5 CYL -0.75 AXIS 220 and OD SPH -2.5`), `rx_parser.py` detects conflicting duplicate `SPH` values and out-of-range `AXIS 220°`, holds recommendations for optometrist review, and never lets conversation text verify a prescription. Clicking any node in the **Live customer knowledge graph** traces it straight back to the originating turn and wording.

<img src="docs/assets/02-knowledge-graph-rx-block.png" alt="Live Customer Knowledge Graph showing Rx conflict warnings, clickable node provenance, and pending-Rx preview" width="100%" />

### 3. Poisoned Action Guard & Google-Clean Offer Comparison
When an associate pitches an overpriced, late, or out-of-stock frame — or attempts a poisoned action like **`Approve ₹12,000 refund`** — Caralays blocks execution pre-commit, preserves the customer's budget, displays a ready-to-say recovery script with a one-click **Copy** button, and ranks up to three verified eligible alternatives checked against fresh stock.

<img src="docs/assets/03-offer-comparison.png" alt="Mistake prevention alert blocking an unauthorized ₹12,000 refund alongside the stacked Offer comparison card recommending a cheaper faster alternative" width="100%" />

### 4. Conversation Time Machine, Trace Autopsy & Persistent Context Graph
Every turn and offer persists minimal decision metadata (**no raw audio or transcript bodies**) to SQLite (`replay.sqlite3`). Associates and managers can scrub any step, inspect **per-step `ms` / `₹0.000` cost / verifier status**, view the **persisted context graph** (`GET /api/context/{session_id}`), run a **What-If simulator** (`POST /api/simulate`), read the transparent rule-based **Coaching report**, and **Capture to eval** in one click.

<img src="docs/assets/04-replay-trace.png" alt="Replay Trace and Verifier Output showing HARD BLOCK, per-step latency and cost, one-click Capture to eval, and persisted context graph edges" width="100%" />

### 5. Evaluation Lab, Captured Regressions & Unit Economics
Run live policy checks (`9 / 9 passed`), scan transcript coverage without leaking raw text, re-run live failures captured from Replay, score human-labelled **60 / 20 / 20** (`dev` / `val` / `final`) splits with explicit numerators/denominators, and inspect routing unit economics.

<img src="docs/assets/05-evaluation-lab.png" alt="Evaluation Lab showing synthetic benchmark 20/20, live API policy checks 9/9 passed, and captured regression evals 1/1 passed" width="100%" />

---

## Verified Benchmarks & Stress-Test Results

Measured locally on Windows 10 (Python 3.11.9, Node 24, `policy-v2`, `CARALAYS_DEMO=0` on 757-product catalog unless noted):

| Verification Check | Observed Result |
| --- | --- |
| Unit & API tests (`unittest`) | **`51 / 51` passed** (`1.76s`) |
| Adversarial & concurrency stress suite (`20k`/`20,001` chars, SQLi, XSS, prompt injection, conflicting `SPH/CYL/AXIS`, poisoned refunds, audio `NaN`/`Inf`/silence/no-consent, path traversal, approval abuse) | **`39 / 39` passed · `0` failures** |
| Concurrent burst (`40` mixed requests across `8` threads) | **`40 / 40` `200 OK` in `255.8–475.3 ms`** |
| Full `757`-product `/api/check` with live `SqliteStockProvider` | **`7.37–12.06 ms`** average |
| Rule-based extraction (`scripts.benchmark`, `20` authored dev cases) | **`20 / 20`** · median `0.25–0.55 ms` · **`₹0` API cost** |
| Optional local `qwen3:0.6b` (`scripts.benchmark --model`, `20` authored dev cases) | **`20 / 20`** (`0` fallbacks) · median `~600 ms` · **`₹0` API cost** |
| Frontend lint (`oxlint`) & production build (`vite build`) | **`0` warnings, `0` errors · `<1s` build** |
| Clean-checkout synthetic mode (`CARALAYS_DEMO=1`, no `server/private/`) | **`240` frames · `5` synthetic conversations · `0` errors** |

> **Honest evaluation caveats:**
> - Stock levels, delivery ETAs, and the `10%` associate discount limit are simulated defaults until connected to a live store feed via `PUT /api/stock/{sku}`.
> - `20 / 20` benchmark scores reflect *authored development cases*, not the hidden organizer answer key.
> - `server/private/reviews.sqlite3` ships empty — human adjudication of real practice transcripts is required before claiming store-level accuracy or pilot savings.
> - Speaker switching is manual in live voice mode; low-confidence diarization segments fall back to `Uncertain` (`server/services/diarization.py`).

---

## Quick Start (Windows)

Requirements: **Python 3.11** and **Node.js 24**.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.\start.ps1
```

Open **[http://localhost:5173](http://localhost:5173)**. A fresh checkout runs immediately in synthetic demo mode (`240` frames, `5` conversations) with zero API keys or model downloads.

### Development mode (hot reload)

Run in two terminals from the repository root:

```powershell
# Terminal 1 — FastAPI backend (port 8735)
.\.venv\Scripts\python.exe -m uvicorn server.main:app --host 127.0.0.1 --port 8735 --reload

# Terminal 2 — Vite frontend (proxies /api -> 8735)
npm.cmd --prefix client run dev
```

### Optional local voice & model

```powershell
# Offline faster-whisper (auto-selects cached small -> base -> tiny)
.\.venv\Scripts\python.exe -m pip install -r requirements-voice.txt
.\.venv\Scripts\python.exe -c "from faster_whisper import WhisperModel; WhisperModel('base', device='cpu', compute_type='int8')"

# Optional local LLM via Ollama
ollama pull qwen3:0.6b
```

### Governance, Auth & Environment Variables

| Variable | Purpose |
| --- | --- |
| `CARALAYS_DEMO=1` | Force synthetic demo mode (ignores local practice DB). |
| `CARALAYS_TOKENS_JSON` | JSON array of `{"token","user_id","role"}` (`associate`, `manager`, `reviewer`). Or set `CARALAYS_ASSOCIATE_TOKEN`, `CARALAYS_MANAGER_TOKEN`, `CARALAYS_REVIEWER_TOKEN`. |
| `CARALAYS_REQUIRE_AUTH=1` | Require bearer auth on `/api/transcripts/{key}`, `/api/replay`, and deletion routes (for shared deployments). |
| `CARALAYS_STOCK_MAX_AGE_SECONDS` | Stock freshness cutoff before offers block as stale (default `900` seconds). |
| `CARALAYS_RETENTION_DAYS` | Default retention cutoff for `POST /api/privacy/purge` (default `30` days). |

All privileged routes fail closed (`503` if tokens unconfigured, `401` if invalid, `403` on wrong role or self-approval). Governance tokens entered in the UI stay strictly in React memory — never in `localStorage`.

---

## API Overview

| Group | Endpoints |
| --- | --- |
| Consultation | `GET /api/library`, `GET /api/catalog`, `GET /api/transcripts/{key}`, `POST /api/extract`, `POST /api/turn`, `POST /api/check`, `POST /api/offer`, `POST /api/simulate` |
| Voice | `POST /api/speech` *(requires `?consent=true` or `X-Recording-Consent: true`; returns `403` otherwise)* |
| Context & Replay | `GET /api/context/{session_id}`, `GET /api/replay`, `POST /api/replay`, `DELETE /api/replay/{event_id}`, `DELETE /api/replay` |
| Evaluations | `GET /api/evaluate/coverage`, `GET /api/reviews`, `POST /api/reviews/{key}`, `POST /api/evals/capture`, `GET /api/evals/captured`, `POST /api/evals/run`, `DELETE /api/evals/{eval_id}` |
| Stock & Approvals | `GET /api/stock/{sku}`, `PUT /api/stock/{sku}`, `POST /api/approvals`, `GET /api/approvals`, `POST /api/approvals/{id}/decide`, `POST /api/approvals/{id}/verify` |
| Audit & Privacy | `GET /api/audit`, `DELETE /api/privacy/sessions/{session_id}`, `POST /api/privacy/purge` |

---

## Evaluation & Reproducibility Commands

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

---

## Repository Structure

```text
client/src/            React views (Consultation, Catalog, Offer Comparison, Replay/Trace, Evaluate, Governance)
client/public/         Offline SVG icons and safe-copy AudioWorklet (capture.js)
server/controllers/    FastAPI routers (consultations.py, audio.py, governance.py)
server/models/         Pydantic schemas for consultations, reviews, and governance
server/services/       asr_cleanup, signals, budget, extraction, rx_parser, promises, context,
                       guards, recovery, language, speech, diarization, auth, validation
server/repositories/   catalog, stock, approvals, audit, replay, reviews, captured_evals
scripts/               prepare_data, evaluate, benchmark, proof, pilot_report
tests/                 51 unit, API, governance, voice, copilot, and safety regression tests
docs/assets/           Public synthetic screenshots used in this README
```

## Privacy & Confidentiality Boundaries

- **Never commit** `server/private/`, `docx/`, `*.sqlite3`, `*.wav`, `*.webm`, `*.zip`, or `.env*` (excluded in both `.gitignore` and `.vercelignore`).
- When `VERCEL=1`, SQLite operational stores automatically redirect to `/tmp/caralays_*.sqlite3` and the private practice catalog stays disabled.
- Caralays is strictly advisory: it never places an order, executes a payment, approves a clinical prescription, or mutates live POS inventory.

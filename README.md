# Caralays

The local docx/ folder is excluded from Git.

## Structure

React views live in `client/src`. FastAPI starts in `server/main.py`. Controllers handle HTTP, models validate requests, services extract and check preferences, and repositories load data. Offline imports live in `scripts/` and automated checks in `tests/`.

## Run locally

Local store consultation prototype. Use Python 3.11 and Node 24. Install Python dependencies with `python -m pip install -r server/requirements.txt` and run `.\start.ps1` in PowerShell. Open http://127.0.0.1:8721. For frontend development use `npm.cmd --prefix client run dev` alongside the server.

## Data

Without the local database the app uses one invented example and four synthetic frames. For authorized local practice, run `python scripts/prepare_data.py "path/to/saved-handbook.html"` before starting. This replaces the local practice tables. Keep the handbook, transcripts, database and catalog private. The local API exposes the practice text. Keep it on loopback. Stock is a simulated flag per product, prices exclude lenses, and the rules are demonstration assumptions.

## Test a consultation

Extract the sample preferences and check with Unknown prescription status. Confirm that no frames appear. Set Verified for the fictional example and check again. Set budget to 1 and verify the app withholds frames. Any edit clears stale results. No orders are submitted.

## Evaluation

Install test dependencies with `python -m pip install -r requirements-dev.txt`. Run `python -m unittest discover -s tests` and `npm.cmd --prefix client run lint`. The tests cover illustrative rules, not verified next-action labels. The input is a single unlabelled transcript. Possible price mentions are evidence for human review only. To compare a future local multilingual model with the rules, annotate customer requirements, supporting spans and expected actions, hold out whole conversations before tuning, and measure field accuracy, next-action accuracy, incorrect approvals, false blocks and latency on identical cases.



### Reproduce the baseline

Run `python -m scripts.evaluate` from the project root. It prints aggregate JSON and exits with a nonzero status if a synthetic scenario fails. The eight invented cases exercise budget, stock, sizing and prescription checks. Transcript counts measure how often the parser proposes a field. They cannot establish accuracy without labels. Timing covers local extraction only. No raw conversations or customer identifiers are printed.

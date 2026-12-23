# Caralays Client

React + Vite frontend for the Caralays store consultation copilot.

## Scripts

Run from the repository root:

```powershell
npm.cmd --prefix client ci
npm.cmd --prefix client run dev
npm.cmd --prefix client run lint
npm.cmd --prefix client run build
```

In development, Vite serves `http://localhost:5173` and proxies `/api` to `http://127.0.0.1:8735` (configured in `vite.config.js`).

## Views

- `App.jsx` / `Desk.jsx` — Consultation workspace, turn composer, editable preferences, live case trigger, and navigation.
- `Voice.jsx` — Consent-gated local microphone capture (`public/capture.js`), dictation, and hands-free pause-based turns.
- `Catalog.jsx` — Frame search with accessible SVG descriptions, offer checking dialog, and Governance handoff for escalations.
- `Rescue.jsx` — Side-by-side comparison of blocked offers and verified alternatives.
- `DecisionMap.jsx` — Preference provenance trace and step-linked coaching notes.
- `History.jsx` — In-tab replay timeline, persisted metadata history with deletion controls, opt-in aggregate coaching summary, and downloadable policy evaluation checks.
- `ReviewQueue.jsx` — Local practice review queue with 60/20/20 splits, pre-populated edits, acceptable actions, disallowed SKUs, evidence phrases, and accuracy numerators/denominators.
- `Governance.jsx` — In-memory bearer token panel for manager approvals, stock freshness lookups/updates, audit log viewing, and retention purges.

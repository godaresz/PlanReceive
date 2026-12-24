# PlanReceive
- Reply to the user in Thai. Design and rules: `docs/superpowers/specs/2026-12-24-manual-receive-web-design.md`.
- Every page keeps the fixed top-left "Made By Suwarot Thanabat L150081".
- Static site in `site/`, no build. Push to `main` deploys to GitHub Pages; show screenshots first.
- `site/data/latest.json` is overwritten on `main` every 15 min by `tools/publish-to-web.ps1`: never edit it, pull before pushing.
- Web "received" marks live in Firestore `manualreceive/marks` of the PlanDelivery Firebase project; its rules are one shared set, never publish rules without the PlanDelivery part.
- The repo is public: no internal addresses, passwords or the Excel macro here.
- `tools/*.ps1` must stay UTF-8 with BOM (Windows PowerShell 5.1 reads Thai wrongly otherwise).

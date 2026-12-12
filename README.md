# WJ Loan Screening

Mobile-first Malaysian car loan pre-qualification and document analyzer.
4-step wizard: car & loan setup → document upload (client-side PDF/photo optimizer) →
AI-extracted figures review → approval dashboard, what-if simulator, action plan and a
WhatsApp-ready 1080×1350 poster.

- Live (standalone): https://mohdridzuan87.github.io/wj-loan-screening/
- Live (SA Hub copy): https://mohdridzuan87.github.io/sa-hub/loan-screening/

## How the two copies stay in sync

- **Code:** this repo is the only source. Pushing to `main` deploys the standalone app
  (`.github/workflows/deploy.yml`). SA Hub's workflow `sync-loan-screening.yml` rebuilds this
  repo with `BASE_PATH=/sa-hub/loan-screening` into `sa-hub/loan-screening/` (every 6 hours, or
  run it manually from the sa-hub Actions tab).
- **Settings:** both copies are on `mohdridzuan87.github.io`, so they share one localStorage key
  (`wj-loan-screening:settings`). Changing Settings in one app updates the other instantly on that device.

## AI document reading (Cloudflare Worker)

GitHub Pages is static, so the Claude call runs in `worker/` (Cloudflare Worker `wj-loan-screening`).
The API key never reaches the browser. One-time setup:

```powershell
cd worker
npx wrangler login
npx wrangler deploy
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put APP_ACCESS_CODE
```

Then open the app → Settings → enter the same Access Code. Without it the app still works with
the sample applicant and manual entry in the review step.

## Scoring

`lib/scoringEngine.ts` is deterministic and transparent: recognized net income, deduplicated
commitments (larger of CCRIS view vs payslip + bank-debit view), flat-rate HP instalment, EZ Beli
Tier 1 (−22% on the 9-year instalment), DSR/NDI, knock-out rules, and bank vs Toyota Capital tracks.

## Local development

```powershell
npm install
npm run dev
```

Pre-qualification estimate only. Subject to official credit assessment.

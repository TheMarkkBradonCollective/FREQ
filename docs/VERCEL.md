# Deploy the website on Vercel

The public site is the Vite app at the repo root. Vercel reads [`vercel.json`](../vercel.json).

## Connect the repo

1. [Vercel](https://vercel.com) → **Add New Project** → import **TheMarkkBradonCollective/FREQ**.
2. Framework preset: **Vite** (or leave on Auto — `vercel.json` sets the rest).
3. Root directory: **/** (repository root).
4. Production branch: **main**.

Every push to `main` triggers a production deploy when the project is linked.

## Environment variables

Add these in **Project → Settings → Environment Variables** for **Production** and **Preview**, then redeploy:

| Name | Value |
| --- | --- |
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | service account `client_email` |
| `GOOGLE_PRIVATE_KEY` | service account `private_key` |
| `SHEET_ID` | Google Sheet ID |
| `JWT_SECRET` | random 32+ character string |

These are server-only (read by the `/api` functions). The website calls its own `/api`, so it needs no client env vars. See [SHEETS.md](./SHEETS.md).

## Local check

```bash
npm ci
npm run build
```

Build output is `dist/`. The SPA fallback is configured in `vercel.json`.

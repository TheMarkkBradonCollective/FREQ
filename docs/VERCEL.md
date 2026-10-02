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
| `NEXT_PUBLIC_SUPABASE_URL` | `https://<project>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |

The same names work as `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. Do not add the Supabase secret key.

Auth redirect URLs in Supabase must include your Vercel URL and `http://localhost:3000` for local dev. See [SUPABASE.md](./SUPABASE.md).

## Local check

```bash
npm ci
npm run build
```

Build output is `dist/`. The SPA fallback is configured in `vercel.json`.

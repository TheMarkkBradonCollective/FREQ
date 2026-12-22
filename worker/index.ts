/**
 * FREQ Cloudflare Worker: serves the built site from ./dist and routes /api/* to
 * the same handler that Pages Functions use (functions/api/[[path]].ts).
 *
 * Deploy: npx wrangler deploy (uses wrangler.toml at the repo root)
 * Secrets (Worker settings): DATABASE_URL, JWT_SECRET. Optional var: CORS_ORIGIN.
 */
import { onRequest } from '../functions/api/[[path]]';

type WorkerEnv = {
  ASSETS: { fetch(request: Request): Promise<Response> };
  DATABASE_URL: string;
  JWT_SECRET: string;
  CORS_ORIGIN?: string;
};

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      return onRequest({ request, env });
    }
    return env.ASSETS.fetch(request);
  },
};

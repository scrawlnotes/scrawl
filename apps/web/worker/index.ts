import { type Env, handle } from './signin';

// The one Worker at app.scrawlwork.com and app.scrawlnotes.com: the sign-ins, and the addresses that are not a file of the app (wrangler.jsonc).

interface Host extends Env {
  /** The app's built files. */
  ASSETS: { fetch: typeof fetch };
}

/**
 * Every address opens the app but a built file's that is not there: as a new version goes out, a
 * place still on the one before is asked for its files, and the page given for one would be kept
 * by the browser for a year in its place (public/_headers).
 */
export function answer(request: Request, env: Host): Promise<Response> | Response {
  const { pathname, origin } = new URL(request.url);
  if (pathname.startsWith('/google/') || pathname.startsWith('/microsoft/')) return handle(request, env);
  if (pathname.startsWith('/assets/')) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return env.ASSETS.fetch(new Request(`${origin}/`, request));
}

export default { fetch: answer };

/**
 * Top-level route choice for the web entry and the bundled Android listener.
 *
 * The Android APK serves its bundle from /freq-web/index.html (reserved
 * appassets host). Every path under /freq-web/ and every /index.html path is a
 * known app route, so the listener opens Home instead of the 404 page.
 */
export const BUNDLE_PREFIX = '/freq-web';
export const BUNDLE_ENTRY_PATH = '/freq-web/index.html';

export type AppRouteKind = 'desk' | 'app' | 'not_found';

export type AppRouteInfo = {
  route: AppRouteKind;
  /** Where "Back to FREQ" must go: the served bundle entry inside the APK, or / on the web. */
  homeHref: string;
  path: string;
  bundledPath: boolean;
  indexHtml: boolean;
};

export function cleanRoutePath(pathname: string): string {
  const raw = (pathname || '/').split('#')[0].split('?')[0].trim();
  const withLeadingSlash = raw.startsWith('/') ? raw : `/${raw}`;
  return withLeadingSlash.replace(/\/+$/, '') || '/';
}

export function isBundledPath(pathname: string): boolean {
  const path = cleanRoutePath(pathname).toLowerCase();
  return path === BUNDLE_PREFIX || path.startsWith(`${BUNDLE_PREFIX}/`);
}

export function resolveAppRoute(pathname: string, bundled = false): AppRouteInfo {
  const path = cleanRoutePath(pathname);
  const lower = path.toLowerCase();
  const bundledPath = lower === BUNDLE_PREFIX || lower.startsWith(`${BUNDLE_PREFIX}/`);
  const indexHtml = lower.endsWith('/index.html');
  // A bundled entry or any /index.html URL is the app root.
  const knownAppRoute = path === '/' || lower === '/index.html' || indexHtml || bundledPath;
  // /desk stays the Chromebook Studio desk only outside the bundled listener.
  const isDeskRoute = !bundled && path === '/desk';
  const route: AppRouteKind = isDeskRoute ? 'desk' : knownAppRoute ? 'app' : 'not_found';
  const homeHref = bundled || bundledPath ? BUNDLE_ENTRY_PATH : '/';
  return { route, homeHref, path, bundledPath, indexHtml };
}

/** True only for an absolute https URL, with no appassets bundle host. */
export function isAbsoluteHttpsUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

/** True when a URL is a path served from inside the APK bundle. */
export function isServedBundleUrl(url: string): boolean {
  if (!url.startsWith(`${BUNDLE_PREFIX}/`)) return false;
  const path = cleanRoutePath(url);
  return !path.includes('..') && !path.includes('\\');
}

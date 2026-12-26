// Vite exposes the deployment base (e.g. "/" locally, "/foodbridge/" on GitHub Pages)
// through import.meta.env.BASE_URL. Clerk redirects and redirect_url query values are
// plain browser URLs, so they need the same base prefix as the router.
const APP_BASE = String(import.meta.env.BASE_URL || '/').replace(/\/?$/, '/')

/** Prefix an app-relative path with the configured Vite base URL. */
export function appPath(path = '/'): string {
  return `${APP_BASE}${path.replace(/^\/+/, '')}`
}

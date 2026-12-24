export const CF_WORKER_URL = 'https://magnetic-rope-ws.ansuyaprasadthapliyal.workers.dev';

/**
 * Resolves the authoritative API base URL across Vite dev, Cloudflare Pages
 * previews/production, and custom origins.
 */
export function getDefaultApiBase(): string {
  const configured = import.meta.env.VITE_API_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window === 'undefined') return CF_WORKER_URL;
  const hostname = window.location.hostname;
  if (hostname.endsWith('.pages.dev')) return CF_WORKER_URL;
  if (hostname === 'localhost' || hostname === '127.0.0.1') return 'http://localhost:3001';
  return window.location.origin;
}

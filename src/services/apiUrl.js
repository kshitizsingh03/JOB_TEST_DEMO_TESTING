// Local Vite handles /api itself. Amplify uses the HTTPS API origin set at build time.
export function apiOrigin(raw = '') {
  const value = raw.trim().replace(/\/+$/, '');
  if (!value) return '';
  const url = new URL(value);
  if (url.origin !== value || (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(url.hostname)))) {
    throw new Error('VITE_API_URL must be an HTTPS origin without /api, path or query.');
  }
  return value;
}
const origin = apiOrigin(import.meta.env?.VITE_API_URL);
export function apiUrl(path) {
  if (!path.startsWith('/api/')) throw new Error('Expected a relative API route');
  return origin + path;
}

function httpsOrigin(value, name) {
  const trimmed = (value || '').trim().replace(/\/+$/, '');
  if (!/^https:\/\//.test(trimmed) || new URL(trimmed).origin !== trimmed) {
    throw new Error(name + ' must be a full HTTPS origin with no path.');
  }
  return trimmed;
}

// Split mode uses sibling hosts so Lax, host-only session cookies remain first-party.
export function origins(env = process.env) {
  if (!env.API_BASE_URL) return null;
  const web = httpsOrigin(env.BASE_URL, 'BASE_URL');
  const api = httpsOrigin(env.API_BASE_URL, 'API_BASE_URL');
  const parent = origin => new URL(origin).hostname.split('.').slice(1).join('.');
  if (web !== api && (!parent(web).includes('.') || parent(web) !== parent(api))) {
    throw new Error('Use sibling hosts, e.g. app.example.com and api.example.com.');
  }
  return { web, api };
}

export function loginDestination(location) {
  return location.startsWith('/') && process.env.API_BASE_URL ? origins().web + location : location;
}

// Never reflect arbitrary Origins or expose the private cron Authorization header.
export function handleCors(req, res) {
  const hosts = origins();
  const origin = req.headers.origin;
  if (hosts && origin) {
    res.setHeader('Vary', 'Origin');
    if (origin === hosts.web || origin === hosts.api) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition, Content-Range, Retry-After');
      if (req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Campus, X-Portal, X-CSRF-Token, Range, Cache-Control, Pragma');
        res.setHeader('Access-Control-Max-Age', '600');
      }
    } else if (req.method === 'OPTIONS') {
      res.writeHead(403).end();
      return true;
    }
  }
  if (req.method !== 'OPTIONS') return false;
  res.writeHead(204).end();
  return true;
}

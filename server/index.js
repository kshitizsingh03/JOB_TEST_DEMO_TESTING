import {clientByDomain,homePath} from './services/domains.js';
import {handleCors} from './origins.js';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { ensureServerStartupEnv, handleApiRequest } from './httpHandler.js';

await ensureServerStartupEnv();

const PORT = Number(process.env.PORT || process.env.API_PORT || 3001);
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const server = http.createServer(async (req, res) => {

  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
  res.setHeader('X-Content-Type-Options','nosniff');
  if (handleCors(req, res)) return;

  const handled = await handleApiRequest(req, res);
  if (handled) return;

  if (['/', '/login', '/learn'].includes((req.url || '/').split('?')[0])) {
    const site = await clientByDomain(req.headers.host).catch(() => null);
    if (site) {
      const page = req.url.startsWith('/learn') ? '/c/' + site.slug + '/learn' : homePath(site);
      res.writeHead(302, { Location: page }).end();
      return;
    }
  }

  if (fs.existsSync(DIST_DIR)) {
    const cleanUrl = (req.url || '/').split('?')[0];
    let filePath = path.join(DIST_DIR, cleanUrl === '/' ? 'index.html' : cleanUrl);
    if (!filePath.startsWith(DIST_DIR+path.sep) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  res.statusCode = 404;
  res.end('Not found');
});

// Large LMS videos may need more than the Node default five-minute upload window.
server.requestTimeout = 60 * 60 * 1000;
server.listen(PORT, process.env.API_HOST || '127.0.0.1', () => {
  console.log(`[JobReady API] listening on http://localhost:${PORT}`);
});
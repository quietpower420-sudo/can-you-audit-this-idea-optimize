import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {
  ROOT_DIR,
  loadEnvFile,
  readStore,
  writeStore,
  dispatchWebhook,
  executeAutopilotCycle
} from './store.mjs';

loadEnvFile();
const PORT = Number(process.env.PORT) || 3000;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png'
};

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try {
        resolve(JSON.parse(body));
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

function serveStatic(reqPath, res) {
  const cleanPath = reqPath === '/' ? '/index.html' : reqPath.split('?')[0];
  const resolved = path.resolve(ROOT_DIR, `.${cleanPath}`);
  if (!resolved.startsWith(ROOT_DIR)) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  // Never expose .env or data/store.json over HTTP
  const rel = path.relative(ROOT_DIR, resolved);
  if (rel.startsWith('.env') || rel.startsWith('data') || rel.startsWith('.git')) {
    res.writeHead(403);
    return res.end('Forbidden');
  }
  if (!fs.existsSync(resolved) || fs.statSync(resolved).isDirectory()) {
    res.writeHead(404);
    return res.end('Not found');
  }
  const ext = path.extname(resolved).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
  fs.createReadStream(resolved).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const urlPath = (req.url || '/').split('?')[0];

  try {
    if (urlPath === '/api/health' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, service: 'soloforge-os', time: new Date().toISOString() });
    }

    if (urlPath === '/api/state' && req.method === 'GET') {
      const store = readStore();
      // Never return raw API keys to the browser unless empty
      const safeSettings = { ...store.settings, openaiKey: store.settings.openaiKey ? 'sk-***configured***' : '' };
      return sendJson(res, 200, { ...store, settings: safeSettings });
    }

    if (urlPath === '/api/config' && req.method === 'POST') {
      const body = await readBody(req);
      const store = readStore();
      if (body.config) store.config = { ...store.config, ...body.config };
      if (body.settings) {
        const incoming = { ...body.settings };
        if (incoming.openaiKey === 'sk-***configured***') {
          delete incoming.openaiKey;
        }
        store.settings = { ...store.settings, ...incoming };
      }
      writeStore(store);
      return sendJson(res, 200, { ok: true });
    }

    if (urlPath === '/api/leads' && req.method === 'POST') {
      const lead = await readBody(req);
      const store = readStore();
      store.leads.unshift(lead);
      store.logs.unshift(`[${new Date().toISOString()}] Lead captured: ${lead.name} (${lead.score}/100)`);
      writeStore(store);
      return sendJson(res, 201, { ok: true, lead });
    }

    if (urlPath === '/api/autopilot/run' && req.method === 'POST') {
      const body = await readBody(req);
      const { runResult } = await executeAutopilotCycle(body.config);
      return sendJson(res, 200, runResult);
    }

    if (urlPath === '/api/webhook/dispatch' && req.method === 'POST') {
      const body = await readBody(req);
      const result = await dispatchWebhook(body.url, body.payload || {});
      return sendJson(res, 200, result);
    }

    if (urlPath === '/api/checkout-intent' && req.method === 'POST') {
      const body = await readBody(req);
      const store = readStore();
      store.checkoutIntents.unshift({ ...body, timestamp: new Date().toISOString() });
      store.logs.unshift(`[${new Date().toISOString()}] Checkout intent: ${body.plan} ($${body.price})`);
      writeStore(store);
      return sendJson(res, 200, { ok: true });
    }

    return serveStatic(urlPath, res);
  } catch (err) {
    return sendJson(res, 500, { ok: false, error: err.message });
  }
});

server.listen(PORT, () => {
  console.log(`SoloForge OS server running at http://localhost:${PORT}`);
});

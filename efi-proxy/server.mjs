import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import crypto from 'node:crypto';

const PORT = Number(process.env.PORT || 8787);
const SECRET = String(process.env.EFI_PROXY_SECRET || '').trim();
if (!SECRET) {
  console.error('Defina EFI_PROXY_SECRET antes de iniciar o proxy.');
  process.exit(1);
}

const HOSTS = {
  live: 'pix.api.efipay.com.br',
  sandbox: 'pix-h.api.efipay.com.br'
};

function loadAgent(mode) {
  const upper = mode.toUpperCase();
  const filePath = process.env[`EFI_CERT_${upper}_P12`];
  const b64 = process.env[`EFI_CERT_${upper}_P12_BASE64`];
  let pfx = null;
  if (filePath && fs.existsSync(filePath)) pfx = fs.readFileSync(filePath);
  else if (b64) pfx = Buffer.from(b64.trim(), 'base64');
  if (!pfx) return null;
  return new https.Agent({ pfx, passphrase: process.env[`EFI_CERT_${upper}_PASS`] || '' });
}

const AGENTS = {
  live: loadAgent('live'),
  sandbox: loadAgent('sandbox')
};

function safeEqual(a, b) {
  const ah = crypto.createHash('sha256').update(String(a || '')).digest();
  const bh = crypto.createHash('sha256').update(String(b || '')).digest();
  return crypto.timingSafeEqual(ah, bh);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', c => {
      size += c.length;
      if (size > 1_048_576) { req.destroy(); reject(new Error('Body too large')); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); }
      catch { reject(new Error('Invalid JSON')); }
    });
    req.on('error', reject);
  });
}

function forwardToEfi(hostname, agent, { path, method, headers, body }) {
  return new Promise((resolve, reject) => {
    const payload = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
    const outHeaders = {
      Accept: 'application/json',
      'User-Agent': 'ArquivosDimas/1.0',
      ...(headers || {})
    };
    if (payload != null) outHeaders['Content-Length'] = Buffer.byteLength(payload);
    const req = https.request({ hostname, port: 443, path, method: method || 'GET', headers: outHeaders, agent, timeout: 15000 }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        status: res.statusCode || 502,
        contentType: res.headers['content-type'] || 'application/json',
        body: Buffer.concat(chunks).toString('utf8')
      }));
    });
    req.on('timeout', () => req.destroy(new Error('Timeout na Efí Bank')));
    req.on('error', reject);
    if (payload != null) req.write(payload);
    req.end();
  });
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, live_cert: !!AGENTS.live, sandbox_cert: !!AGENTS.sandbox }));
  }
  if (req.method !== 'POST' || req.url !== '/proxy') {
    res.writeHead(404, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Not found' }));
  }
  if (!safeEqual(req.headers['x-proxy-secret'], SECRET)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: 'Unauthorized' }));
  }
  try {
    const input = await readJson(req);
    const mode = input.mode === 'live' ? 'live' : 'sandbox';
    const path = String(input.path || '');
    if (!/^\/(oauth\/token|v2\/)/.test(path)) {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: 'Path not allowed' }));
    }
    const agent = AGENTS[mode];
    if (!agent) {
      res.writeHead(503, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: `Certificado ${mode} não carregado no proxy.` }));
    }
    const out = await forwardToEfi(HOSTS[mode], agent, input);
    res.writeHead(out.status, { 'Content-Type': out.contentType });
    return res.end(out.body);
  } catch (e) {
    res.writeHead(502, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ error: e.message || 'Proxy error' }));
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Efí mTLS proxy listening on :${PORT} (live=${!!AGENTS.live}, sandbox=${!!AGENTS.sandbox})`);
});

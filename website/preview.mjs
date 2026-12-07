import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { openMembershipDatabase } from './sqlite.mjs';
import worker from './worker.mjs';

const origin = 'http://127.0.0.1:9182';
const session = randomBytes(32).toString('hex');
const DB = openMembershipDatabase(fileURLToPath(new URL('./.preview-membership.sqlite', import.meta.url)));

http.createServer(async (req, res) => {
  try {
    if (req.headers.host !== new URL(origin).host) { res.writeHead(403).end(); return; }
    const url = new URL(req.url, origin);
    const headers = new Headers(req.headers);
    headers.delete('oai-authenticated-user-id');
    if (url.pathname === '/signin-with-chatgpt' && req.method === 'GET') {
      const target = url.searchParams.get('return_to');
      const destination = /^\/account(?:\?plan=(?:pro|team))?$/.test(target || '') ? target : '/account';
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(`<!doctype html><html lang="tr"><meta charset="utf-8"><title>Yerel üyelik testi</title><h1>Yerel üyelik önizlemesi</h1><p>Bu testte ChatGPT hesabı veya ödeme bilgisi kullanılmaz.</p><form method="post" action="/preview-signin"><input type="hidden" name="destination" value="${destination}"><button>Test hesabıyla devam et</button></form></html>`);
      return;
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > 4096) { res.writeHead(413).end(); return; }
      chunks.push(chunk);
    }
    const request = new Request(url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : Buffer.concat(chunks) });
    if (url.pathname === '/preview-signin' && req.method === 'POST' && headers.get('origin') === origin) {
      const target = (await request.formData()).get('destination');
      const destination = /^\/account(?:\?plan=(?:pro|team))?$/.test(target || '') ? target : '/account';
      res.writeHead(303, { Location: destination, 'Set-Cookie': `agent_hub_preview=${session}; HttpOnly; SameSite=Strict; Path=/`, 'Cache-Control': 'no-store' }).end();
      return;
    }
    if ((headers.get('cookie') || '').split(';').some(value => value.trim() === `agent_hub_preview=${session}`)) request.headers.set('oai-authenticated-user-id', 'local-preview');
    const response = await worker.fetch(request, { DB });
    res.writeHead(response.status, Object.fromEntries(response.headers));
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    res.writeHead(500).end('Yerel önizleme hatası');
  }
}).listen(9182, '127.0.0.1', () => process.stdout.write(`${origin}/\n`));

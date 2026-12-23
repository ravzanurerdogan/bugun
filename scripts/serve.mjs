// Bağımlılıksız geliştirme sunucusu: statik dosyalar + api/ fonksiyonları (Vercel'in yerel karşılığı).
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { extname, join, normalize, sep } from 'node:path';

const root = fileURLToPath(new URL('..', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.json': 'application/json', '.png': 'image/png' };
const PUBLIC = ['index.html', 'icon.svg', 'css', 'js', 'vendor', 'fonts'];

createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html';
  if (path === 'api/intent' || path === 'api/news') {
    let body = '';
    for await (const c of req) body += c;
    try { req.body = body ? JSON.parse(body) : undefined; } catch { req.body = undefined; }
    res.status = (c) => { res.statusCode = c; return res; };
    res.json = (o) => { res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); return res; };
    const { default: handler } = await import(`../${path}.js`);
    return handler(req, res).catch((e) => { console.error(e); if (!res.writableEnded) res.status(500).json({ error: 'upstream' }); });
  }
  const file = normalize(path);
  if (!PUBLIC.includes(file.split(sep)[0])) { res.statusCode = 404; return res.end('Bulunamadı'); }
  try {
    const data = await readFile(join(root, file));
    res.setHeader('content-type', `${TYPES[extname(file)] ?? 'application/octet-stream'}; charset=utf-8`);
    res.end(data);
  } catch { res.statusCode = 404; res.end('Bulunamadı'); }
}).listen(process.env.PORT ?? 3000, () => console.log(`http://localhost:${process.env.PORT ?? 3000}`));

// Vercel fonksiyonu: Gemini anahtarı yalnızca burada, ortam değişkeninde durur.
import { callGemini, DEFAULT_MODEL } from '../js/gemini.js';
import { validateDecision } from '../js/schema.js';

// Kendi adresi dışında yalnızca GitHub Pages kopyası bu fonksiyonu çağırabilir.
const ALLOWED_ORIGINS = ['https://ravzanurerdogan.github.io'];

const hits = new Map(); // En iyi çaba: her fonksiyon kopyası kendi sayacını tutar.
function limited(ip, now = Date.now()) {
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 60_000);
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 5000) hits.clear();
  return recent.length > 20;
}

export default async function handler(req, res) {
  res.setHeader('cache-control', 'no-store');
  res.setHeader('vary', 'Origin');
  const origin = req.headers.origin;
  const allowed = ALLOWED_ORIGINS.includes(origin);
  if (allowed) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('access-control-allow-headers', 'content-type');
    res.setHeader('access-control-allow-methods', 'GET, POST');
  }
  if (req.method === 'OPTIONS') return res.status(204).end();
  const key = process.env.GEMINI_API_KEY;
  if (req.method === 'GET') return res.status(200).json({ ready: Boolean(key) });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method' });
  if (!key) return res.status(503).json({ error: 'nokey' });

  let sameOrigin = false;
  try { sameOrigin = new URL(origin).host === req.headers.host; } catch { /* origin yok */ }
  if (!sameOrigin && !allowed) return res.status(403).json({ error: 'origin' });
  if (limited(String(req.headers['x-forwarded-for'] ?? '').split(',')[0])) return res.status(429).json({ error: 'quota' });

  const b = req.body ?? {};
  const ok = typeof b.text === 'string' && b.text.trim() && b.text.length <= 1500
    && typeof b.now === 'string' && b.now.length <= 40
    && Array.isArray(b.boxes) && b.boxes.length <= 60 && JSON.stringify(b.boxes).length <= 60_000;
  if (!ok) return res.status(400).json({ error: 'input' });

  try {
    const raw = await callGemini(
      { text: b.text.trim(), now: b.now, boxes: b.boxes, selectedId: b.selectedId ?? null, pendingId: b.pendingId ?? null },
      { key, model: process.env.GEMINI_MODEL || DEFAULT_MODEL, signal: AbortSignal.timeout(20_000) },
    );
    validateDecision(raw, b.boxes);
    return res.status(200).json(raw);
  } catch (e) {
    const code = e.code ?? 'format';
    console.error('intent', code, e.message);
    return res.status({ timeout: 504, quota: 429 }[code] ?? 502).json({ error: code, detail: String(e.message).slice(0, 400) });
  }
}

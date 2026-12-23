// Karar sırası: kullanıcının kendi anahtarı, sunucudaki anahtar, yerel kurallar.
import { callGemini, EngineError } from './gemini.js';
import { validateDecision, SchemaError } from './schema.js';
import { decideLocally } from './localEngine.js';
import { apiUrl } from './config.js';

const TIMEOUT = 25_000;
let serverReady = null;

async function checkServer() {
  if (serverReady !== null) return serverReady;
  try {
        const r = await fetch(apiUrl('api/intent'), { signal: AbortSignal.timeout(6000) });
    serverReady = r.ok && (await r.json()).ready === true;
  } catch { serverReady = false; }
  return serverReady;
}
export const engineName = async (key) => (key ? 'kendi' : (await checkServer()) ? 'sunucu' : 'yerel');

async function callServer(input) {
  let r;
  try {
        r = await fetch(apiUrl('api/intent'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), signal: AbortSignal.timeout(TIMEOUT) });
  } catch (e) { throw new EngineError(e.name === 'TimeoutError' ? 'timeout' : 'network'); }
  let body;
  try { body = await r.json(); } catch { throw new EngineError('format'); }
  if (!r.ok) throw new EngineError(body.error ?? 'upstream');
  return body;
}

const REASONS = {
  timeout: 'Yapay zekâ zamanında yanıt vermedi.',
  network: 'Yapay zekâya ulaşılamadı, internet bağlantını kontrol et.',
  quota: 'Yapay zekânın ücretsiz kullanım sınırı doldu, bir dakika sonra yeniden dene.',
  key: 'Gemini anahtarı kabul edilmedi, ayarlardan kontrol et.',
  format: 'Yapay zekâ anlaşılmaz bir yanıt verdi, bu yanıt kullanılmadı.',
};
export const reasonText = (code) => REASONS[code] ?? 'Yapay zekâ şu anda çalışmıyor.';

/** Özel mektupların metni, kullanıcı o mektubu düzenlemiyorsa dışarı gönderilmez. */
export function redact(boxes, openIds) {
  return boxes.map((b) => {
    const { done, log, start, ...rest } = b;
    return b.type === 'letter' && !openIds.includes(b.id) ? { ...rest, text: '(gizli mektup)' } : rest;
  });
}

/** Her zaman doğrulanmış bir karar döner; yapay zekâ düşerse `warning` dolu gelir. */
export async function decide({ text, now, boxes, selectedId, pendingId, key }) {
  const input = { text, now, boxes: redact(boxes, [selectedId, pendingId]), selectedId, pendingId };
  const engine = await engineName(key);
  let warning = '';
  if (engine !== 'yerel') {
    try {
      const raw = engine === 'kendi' ? await callGemini(input, { key, signal: AbortSignal.timeout(TIMEOUT) }) : await callServer(input);
      return { ...validateDecision(raw, boxes), engine, warning };
    } catch (e) {
      warning = reasonText(e instanceof SchemaError ? 'format' : e.code);
    }
  }
  try {
    return { ...validateDecision(decideLocally(input), boxes), engine: 'yerel', warning };
  } catch {
    return { action: 'clarify', message: 'Bunu bir kutuya çeviremedim, başka türlü yazar mısın?', engine: 'yerel', warning };
  }
}

// Hem tarayıcı (kullanıcının kendi anahtarı) hem sunucu (Vercel) aynı çağrıyı kullanır.
import { CATALOG, DECISION_JSON_SCHEMA, MOODS, TONES, validateDecision } from './schema.js';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt.js';
import { findMinutes } from './localEngine.js';

// Hızlı model önce denenir; yanıt veremezse ikincisine geçilir.
export const DEFAULT_MODEL = 'gemini-3.5-flash-lite';
const BACKUP_MODEL = 'gemini-3.5-flash';
const FIRST_TRY_MS = 7000;

export class EngineError extends Error {
  constructor(code, detail = '') { super(detail || code); this.code = code; }
}

const EXAMPLES = `

ÖRNEKLER (simdi: 2026-12-23T10:00)
istek: İstanbul hava durumu
{"action":"create","message":"İstanbul'un havasını getirdim.","widget":{"type":"weather","title":"İstanbul hava durumu","city":"İstanbul"}}
istek: 15 Ocak 09:00 final sınavı için geri sayım
{"action":"create","message":"Geri sayım başladı.","widget":{"type":"countdown","title":"Final sınavı","target":"2027-01-15T09:00"}}
istek: Kötü hissettiğimde bana şunu göster: Bu da geçecek
{"action":"create","message":"Mektubun zarfta, o gün açılacak.","widget":{"type":"letter","title":"Kötü günüm için","mood":"kotu","text":"Bu da geçecek"}}
istek: Annemin doğum günü 14 Mart
{"action":"create","message":"Her yıl hatırlatacağım.","widget":{"type":"birthday","title":"Annemin doğum günü","date":"03-14"}}
istek: Telefonu günde 2 saate düşürmek istiyorum
{"action":"create","message":"Hedefin hazır.","widget":{"type":"screentime","title":"Telefon kullanımım","limit":120}}
istek: Haftalık ciro: Pzt 1200, Sal 950
{"action":"create","message":"Grafiğini çizdim.","widget":{"type":"chart","title":"Haftalık ciro","kind":"bar","points":[{"label":"Pzt","value":1200},{"label":"Sal","value":950}]}}
istek: Bugün kötü hissediyorum
{"action":"checkin","message":"Söylediğin için sağ ol.","mood":"kotu"}
istek: Bugün telefona 2 buçuk saat baktım (kutularda id'si t1 olan bir screentime var; saat dakikaya çevrilir)
{"action":"log","targetId":"t1","message":"Bugüne yazdım.","minutes":150}
istek: Bugün yürüyüş yaptım (kutularda id'si h1 olan bir yürüyüş alışkanlığı var)
{"action":"log","targetId":"h1","message":"Bugün için işaretledim."}`;

const SCHEMA = structuredClone(DECISION_JSON_SCHEMA);
SCHEMA.properties.widget.required = ['type', 'title'];

const base = (input) => ({
  systemInstruction: { parts: [{ text: SYSTEM_PROMPT + EXAMPLES }] },
  contents: [{ role: 'user', parts: [{ text: buildUserMessage(input) }] }],
});

// Güncel istek biçimi; tanınmadığı durumda ikinci biçime düşülür.
const BODIES = [
  (i) => ({ ...base(i), generationConfig: { temperature: 0, seed: 7, thinkingConfig: { thinkingLevel: 'low' }, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: SCHEMA } } } }),
  (i) => ({ ...base(i), generationConfig: { temperature: 0, seed: 7, responseMimeType: 'application/json', responseJsonSchema: SCHEMA } }),
];

const isTimeout = (e) => e?.name === 'AbortError' || e?.name === 'TimeoutError';

/** Metindeki JSON nesnesini bulur; başında ya da sonunda açıklama olsa da çalışır. */
function parseJson(text) {
  try { return JSON.parse(text); } catch { return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)); }
}

const ALIAS = { location: 'city', content: 'text', body: 'text', datetime: 'target', link: 'url', tasks: 'items', data: 'points' };
const plain = (s) => String(s).toLocaleLowerCase('tr').replace(/[ıöüğşç]/g, (c) => ({ ı: 'i', ö: 'o', ü: 'u', ğ: 'g', ş: 's', ç: 'c' })[c]);
const empty = (v) => v === null || v === undefined || v === '' || (Array.isArray(v) && !v.length);
const TITLES = { weather: (w) => `${w.city} hava durumu`, news: () => 'Bugünün gündemi', clock: () => 'Saat', note: () => 'Not', todo: () => 'Yapılacaklar', countdown: () => 'Geri sayım', letter: () => 'Kendime mektup', screentime: () => 'Telefon kullanımım', chart: () => 'Grafik', habit: () => 'Alışkanlığım', birthday: () => 'Özel gün', link: (w) => String(w.url).replace(/^https?:\/\//, '') };

/** Modelin küçük biçim hatalarını toparlar. Son söz yine şemanındır: burada güvenlik kontrolü yapılmaz. */
export function tidy(raw) {
  const r = Array.isArray(raw) ? raw[0] : raw;
  if (!r || typeof r !== 'object') return r;
  const out = {};
  for (const k of ['action', 'targetId', 'message', 'mood', 'minutes']) if (!empty(r[k])) out[k] = r[k];
  if (out.mood) out.mood = plain(out.mood);
  out.message = String(out.message ?? 'Hazır.').slice(0, 400);
  if (['checkin', 'log', 'clarify', 'delete'].includes(out.action) || !r.widget || typeof r.widget !== 'object') return out;

  const w = {};
  for (const [k0, v] of Object.entries(r.widget)) {
    const k = ALIAS[k0] ?? k0;
    if (!empty(v) && (k in SCHEMA.properties.widget.properties)) w[k] ??= v;
  }
  if (w.type === 'letter' && !w.mood && out.mood) w.mood = out.mood;
  if (w.mood) w.mood = plain(w.mood);
  if (w.tone) { w.tone = plain(w.tone); if (!TONES.includes(w.tone)) delete w.tone; }
  if (w.w) w.w = Math.min(12, Math.max(2, Math.round(w.w))) || undefined;
  if (w.h) w.h = Math.min(8, Math.max(1, Math.round(w.h))) || undefined;
  if (typeof w.target === 'string') { const m = /^(\d{4}-\d\d-\d\d)(?:[T ](\d\d:\d\d))?/.exec(w.target); if (m) w.target = `${m[1]}T${m[2] ?? '09:00'}`; }
  if (typeof w.date === 'string') w.date = w.date.replace(/^\d{4}-/, '').slice(0, 5);
  if (typeof w.url === 'string' && /^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(w.url)) w.url = `https://${w.url}`;
  if (typeof w.limit === 'string') w.limit = Number(w.limit);
  if (Array.isArray(w.items)) w.items = w.items.map((x) => (typeof x === 'string' ? { text: x } : x));
  if (Array.isArray(w.points)) w.points = w.points.map((p) => ({ ...p, value: Number(p?.value) }));
  if (out.action === 'create' && !w.title && Object.hasOwn(CATALOG, w.type)) w.title = TITLES[w.type](w).slice(0, 80);
  if (w.type !== 'letter') delete w.mood;
  if (w.mood && !MOODS.includes(w.mood)) delete w.mood;
  out.widget = w;
  if (w.type !== 'letter') delete out.mood;
  return out;
}

let bodyIndex = 0; // Çalışan istek biçimi hatırlanır, her seferinde yeniden denenmez.

async function ask(input, { key, model, signal, fetchImpl }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res;
  for (let i = bodyIndex; i < BODIES.length; i++) {
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(BODIES[i](input)),
        signal,
      });
    } catch (e) {
      throw new EngineError(isTimeout(e) ? 'timeout' : 'network');
    }
    if (res.status !== 400) { if (res.ok) bodyIndex = i; break; }
    const detail = await res.text().catch(() => '');
    if (/API.?key/i.test(detail)) throw new EngineError('key');
    if (i === BODIES.length - 1) throw new EngineError('upstream', `${model} 400 ${detail.slice(0, 200)}`);
  }
  if (res.status === 401 || res.status === 403) throw new EngineError('key');
  if (res.status === 429) throw new EngineError('quota', `${model} 429`);
  if (!res.ok) throw new EngineError('upstream', `${model} ${res.status}`);
  let text = '';
  try {
    const data = await res.json();
    text = data.candidates[0].content.parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    const decision = tidy(parseJson(text));
    // Model süreyi yazmayı atlarsa kullanıcının kendi cümlesinden hesaplanır.
    if (decision?.action === 'log' && decision.minutes === undefined) decision.minutes = findMinutes(input.text.toLocaleLowerCase('tr')) ?? undefined;
    validateDecision(decision, input.boxes ?? []);
    return decision;
  } catch (e) {
    if (isTimeout(e)) throw new EngineError('timeout');
    throw new EngineError('format', `${model} ${e.message} | ${text.slice(0, 300)}`);
  }
}

/** Doğrulanmış karar döndürür. İlk model gecikir, cevap veremez ya da bozuk cevap verirse yedek model denenir. */
export async function callGemini(input, { key, model = DEFAULT_MODEL, signal, fetchImpl = fetch }) {
  const quick = AbortSignal.timeout(FIRST_TRY_MS);
  try {
    return await ask(input, { key, model, signal: signal ? AbortSignal.any([signal, quick]) : quick, fetchImpl });
  } catch (e) {
    if (['key', 'network'].includes(e.code) || signal?.aborted || model === BACKUP_MODEL) throw e;
    return ask(input, { key, model: BACKUP_MODEL, signal, fetchImpl });
  }
}

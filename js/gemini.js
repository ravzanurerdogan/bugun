// Hem tarayıcı (kullanıcının kendi anahtarı) hem sunucu (Vercel) aynı çağrıyı kullanır.
import { DECISION_JSON_SCHEMA } from './schema.js';
import { SYSTEM_PROMPT, buildUserMessage } from './prompt.js';

export const DEFAULT_MODEL = 'gemini-3.5-flash';

export class EngineError extends Error {
  constructor(code, detail = '') { super(detail || code); this.code = code; }
}

const base = (input) => ({
  systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
  contents: [{ role: 'user', parts: [{ text: buildUserMessage(input) }] }],
});

// Güncel istek biçimi; eski sürümlerin tanımadığı durumda ikinci biçime düşülür.
const BODIES = [
  (i) => ({ ...base(i), generationConfig: { temperature: 0, seed: 7, responseFormat: { text: { mimeType: 'APPLICATION_JSON', schema: DECISION_JSON_SCHEMA } } } }),
  (i) => ({ ...base(i), generationConfig: { temperature: 0, seed: 7, responseMimeType: 'application/json', responseJsonSchema: DECISION_JSON_SCHEMA } }),
];

export async function callGemini(input, { key, model = DEFAULT_MODEL, signal, fetchImpl = fetch }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res;
  for (const [i, body] of BODIES.entries()) {
    try {
      res = await fetchImpl(url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body(input)),
        signal,
      });
    } catch (e) {
      throw new EngineError(e?.name === 'AbortError' || e?.name === 'TimeoutError' ? 'timeout' : 'network');
    }
    if (res.status !== 400) break;
    const detail = await res.text().catch(() => '');
    if (/API.?key/i.test(detail)) throw new EngineError('key');
    if (i === BODIES.length - 1) throw new EngineError('upstream', '400');
  }
  if (res.status === 401 || res.status === 403) throw new EngineError('key');
  if (res.status === 429) throw new EngineError('quota');
  if (!res.ok) throw new EngineError('upstream', String(res.status));
  try {
    const data = await res.json();
    const text = data.candidates[0].content.parts.filter((p) => !p.thought).map((p) => p.text ?? '').join('');
    return JSON.parse(text);
  } catch (e) {
    throw new EngineError(e?.name === 'AbortError' || e?.name === 'TimeoutError' ? 'timeout' : 'format');
  }
}

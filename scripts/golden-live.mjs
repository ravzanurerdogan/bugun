// Golden set'i gerçek modelle dener: GEMINI_API_KEY=... npm run golden:live
import { readFileSync } from 'node:fs';
import { callGemini, DEFAULT_MODEL } from '../js/gemini.js';
import { checkCase } from '../tests/goldenCheck.js';

const key = process.env.GEMINI_API_KEY;
if (!key) { console.error('GEMINI_API_KEY ortam değişkeni gerekli.'); process.exit(2); }
const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
const g = JSON.parse(readFileSync(new URL('../tests/golden.json', import.meta.url)));
let ok = 0;
for (const c of g.cases) {
  try {
    const raw = await callGemini({ text: c.intent, now: g.now, boxes: c.context ? g.context : [] }, { key, model, signal: AbortSignal.timeout(30_000) });
    checkCase(c, raw, g.context); ok++; console.log('geçti ', c.intent);
  } catch (e) { console.log('KALDI ', c.intent, '|', e.message.split('\n')[0]); }
  await new Promise((r) => setTimeout(r, 5000)); // ücretsiz katmanın dakika sınırı
}
console.log(`${model}: ${ok}/${g.cases.length}`);
process.exit(ok === g.cases.length ? 0 : 1);

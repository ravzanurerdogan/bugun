import test from 'node:test';
import assert from 'node:assert/strict';
import { callGemini } from '../../js/gemini.js';
import { parseFeed } from '../../api/news.js';
import handler from '../../api/intent.js';

const reply = (status, body) => ({ status, ok: status < 400, text: async () => JSON.stringify(body), json: async () => body });
const good = { candidates: [{ content: { parts: [{ thought: true, text: 'düşünce' }, { text: '{"action":"clarify","message":"Hangi şehir?"}' }] } }] };
const input = { text: 'hava', now: '2026-12-23T10:00' };

test('yanıtı ayrıştırır, düşünce parçasını atlar, temperature 0 gönderir', async () => {
  let sent;
  const out = await callGemini(input, { key: 'k', fetchImpl: async (u, o) => { sent = JSON.parse(o.body); return reply(200, good); } });
  assert.equal(out.action, 'clarify'); assert.equal(sent.generationConfig.temperature, 0);
});
test('ilk istek biçimi tanınmazsa ikincisini dener', async () => {
  let n = 0;
  await callGemini(input, { key: 'k', fetchImpl: async () => (n++ ? reply(200, good) : reply(400, { error: 'Unknown name "responseFormat"' })) });
  assert.equal(n, 2);
});
test('hata kodları ayrılır', async () => {
  const code = async (impl) => callGemini(input, { key: 'k', fetchImpl: impl }).then(() => null, (e) => e.code);
  assert.equal(await code(async () => reply(429, {})), 'quota');
  assert.equal(await code(async () => reply(400, { error: 'API key not valid' })), 'key');
  assert.equal(await code(async () => reply(503, {})), 'upstream');
  assert.equal(await code(async () => reply(200, { candidates: [{ content: { parts: [{ text: '{bozuk' }] } }] })), 'format');
  assert.equal(await code(async () => { throw Object.assign(new Error(), { name: 'TimeoutError' }); }), 'timeout');
  assert.equal(await code(async () => { throw new TypeError('fetch'); }), 'network');
});
test('sunucu anahtarsızken ve başka siteden gelen istekte reddeder', async () => {
  const call = async (req) => { const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; } }; await handler({ headers: {}, ...req }, r); return r; };
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual((await call({ method: 'GET' })).body, { ready: false });
  assert.equal((await call({ method: 'POST' })).code, 503);
  process.env.GEMINI_API_KEY = 'test';
  assert.equal((await call({ method: 'POST', headers: { origin: 'https://kotu.example', host: 'bugun.example' } })).code, 403);
  assert.equal((await call({ method: 'POST', headers: { origin: 'https://bugun.example', host: 'bugun.example' }, body: { text: '' } })).code, 400);
  delete process.env.GEMINI_API_KEY;
});
test('RSS başlıkları güvenle ayrıştırılır', () => {
  const xml = '<rss><item><title><![CDATA[Bir &amp; iki <b>x</b>]]></title><link>https://a.b/1</link></item><item><title>Y</title><link>javascript:x</link></item></rss>';
  assert.deepEqual(parseFeed(xml), [{ title: 'Bir & iki x', url: 'https://a.b/1' }]);
});

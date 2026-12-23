import test from 'node:test';
import assert from 'node:assert/strict';
import { callGemini, tidy } from '../../js/gemini.js';
import { parseFeed } from '../../api/news.js';
import { validateDecision } from '../../js/schema.js';
import { apiUrl } from '../../js/config.js';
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
test('model küçük biçim hataları yaparsa toparlanır', () => {
  const ok = (r) => validateDecision(tidy(r), []).widget;
  assert.equal(ok({ action: 'create', message: '', widget: { type: 'weather', city: 'İzmir', tone: '', target: '', mood: '' } }).title, 'İzmir hava durumu');
  assert.equal(ok({ action: 'create', message: 'x', widget: { type: 'countdown', title: 'F', target: '2027-01-15T09:00:00+03:00' } }).target, '2027-01-15T09:00');
  assert.equal(ok({ action: 'create', message: 'x', widget: { type: 'countdown', title: 'F', target: '' } }).target, undefined);
  assert.equal(ok({ action: 'create', message: 'x', mood: 'kötü', widget: { type: 'letter', title: 'F', text: 'a' } }).mood, 'kotu');
  assert.equal(ok([{ action: 'create', message: 'x', widget: { type: 'birthday', title: 'F', date: '2027-03-14', w: 40 } }]).date, '03-14');
  assert.throws(() => ok({ action: 'create', message: 'x', widget: { type: 'link', title: 'F', url: 'javascript:alert(1)' } }));
  assert.throws(() => ok({ action: 'create', message: 'x', widget: { type: 'iframe', title: 'F' } }));
});
test('ilk model bozuk cevap verirse yedek model denenir', async () => {
  const models = [];
  await callGemini(input, { key: 'k', fetchImpl: async (u) => { models.push(u.match(/models\/([^:]+)/)[1]); return models.length === 1 ? reply(503, {}) : reply(200, good); } });
  assert.deepEqual(models, ['gemini-3.5-flash-lite', 'gemini-3.5-flash']);
});
test('model süreyi atlarsa kullanıcının cümlesinden hesaplanır', async () => {
  const boxes = [{ id: 't', type: 'screentime', title: 'Telefon', limit: 120 }];
  const raw = { candidates: [{ content: { parts: [{ text: '{"action":"log","targetId":"t","message":"ok"}' }] } }] };
  const d = await callGemini({ text: 'Bugün telefonu 3 saat kullandım', now: input.now, boxes }, { key: 'k', fetchImpl: async () => reply(200, raw) });
  assert.equal(d.minutes, 180);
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
  const call = async (req) => { const r = { setHeader() {}, status(c) { this.code = c; return this; }, json(b) { this.body = b; return this; }, end() { return this; } }; await handler({ headers: {}, ...req }, r); return r; };
  delete process.env.GEMINI_API_KEY;
  assert.deepEqual((await call({ method: 'GET' })).body, { ready: false });
  assert.equal((await call({ method: 'POST' })).code, 503);
  process.env.GEMINI_API_KEY = 'test';
  assert.equal((await call({ method: 'POST', headers: { origin: 'https://kotu.example', host: 'bugun.example' } })).code, 403);
  assert.equal((await call({ method: 'POST', headers: { origin: 'https://bugun.example', host: 'bugun.example' }, body: { text: '' } })).code, 400);
  const pages = { origin: 'https://ravzanurerdogan.github.io', host: 'bugun.example' };
  assert.equal((await call({ method: 'OPTIONS', headers: pages })).code, 204);
  assert.equal((await call({ method: 'POST', headers: pages, body: { text: '' } })).code, 400);
  delete process.env.GEMINI_API_KEY;
});
test('GitHub Pages kopyası Vercel fonksiyonlarını kullanır', () => {
  assert.equal(apiUrl('api/news', 'ravzanurerdogan.github.io'), 'https://bugun-ctsm.vercel.app/api/news');
  assert.equal(apiUrl('api/news', 'bugun-ctsm.vercel.app'), 'api/news');
});
test('RSS başlıkları güvenle ayrıştırılır', () => {
  const xml = '<rss><item><title><![CDATA[Bir &amp; iki <b>x</b>]]></title><link>https://a.b/1</link></item><item><title>Y</title><link>javascript:x</link></item></rss>';
  assert.deepEqual(parseFeed(xml), [{ title: 'Bir & iki x', url: 'https://a.b/1' }]);
});

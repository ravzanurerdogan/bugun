import { test, expect } from '@playwright/test';
import { open, login, write, box } from './helpers.js';

const reply = (json, status = 200) => (r) => r.fulfill({ status, json });

test('yapay zekânın geçerli kararı kutuya dönüşür, istekte kapalı mektup metni yoktur', async ({ page }) => {
  let sent;
  await open(page, { ai: (r) => { sent = r.request().postDataJSON(); return sent.text.startsWith('Kötü')
    ? r.fulfill({ json: { action: 'create', message: 'Olur.', widget: { type: 'letter', title: 'Kötü gün', mood: 'kotu', text: 'çok özel söz' } } })
    : r.fulfill({ json: { action: 'create', message: 'Hazır.', widget: { type: 'note', title: 'Yapay', text: 'merhaba', limit: null } } }); } });
  await login(page);
  await write(page, 'Kötü günüm için mektup'); await page.click('#yes');
  await write(page, 'bir şey'); await expect(box(page, 'Yapay')).toHaveCount(1);
  expect(JSON.stringify(sent)).not.toContain('çok özel söz');
});

for (const [name, ai, msg] of [
  ['bozuk çıktı', reply({ action: 'create', message: 'x', widget: { type: 'iframe', title: 'x', html: '<script>' } }), 'anlaşılmaz bir yanıt'],
  ['JSON olmayan yanıt', (r) => r.fulfill({ status: 200, body: '<html>' }), 'anlaşılmaz bir yanıt'],
  ['kota', reply({ error: 'quota' }, 429), 'kullanım sınırı'],
  ['zaman aşımı', reply({ error: 'timeout' }, 504), 'zamanında yanıt vermedi'],
  ['bağlantı kopması', (r) => r.abort(), 'ulaşılamadı'],
]) {
  test(`Z9 ${name}: sayfa çökmez, açıklama gösterilir`, async ({ page }) => {
    const errors = []; page.on('pageerror', (e) => errors.push(e.message));
    await open(page, { ai }); await login(page);
    await write(page, 'Final sınavıma geri sayım koy');
    await expect(page.locator('#say.warn')).toContainText(msg);
    await expect(page.locator('.pending')).toHaveCount(1);
    await page.click('#yes');
    await expect(page.locator('.box')).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test('Z9 hava ve haber servisi düşerse kutu kendini anlatır', async ({ page }) => {
  await open(page);
  await page.route(/open-meteo/, (r) => r.abort()); await page.route('**/api/news', (r) => r.fulfill({ status: 502, json: {} }));
  await login(page);
  await write(page, 'İstanbul hava durumu'); await expect(page.locator('.box')).toContainText('alınamadı'); await page.click('#yes');
  await write(page, 'Bugünün gündemi'); await expect(box(page, 'gündem')).toContainText('alınamadı');
});

test('Z9 bozuk kayıt tuvali kilitlemez', async ({ page }) => {
  await open(page); await login(page);
  await write(page, 'Not: sağlam'); await page.click('#yes');
  await page.evaluate(() => { const k = 'bugun:v1:canvas:deneme'; const d = JSON.parse(localStorage[k]); d.boxes.push({ id: 'z', x: 0, y: 5, type: 'yok' }); localStorage[k] = JSON.stringify(d); });
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(1); await expect(page.locator('#say')).toContainText('1 kutu bozuk');
});

test('kullanıcı metni HTML olarak çalışmaz', async ({ page }) => {
  await open(page); await login(page);
  await write(page, 'Not: <img src=x onerror="window.hacked=1">');
  await expect(page.locator('.box img')).toHaveCount(0); await expect(page.locator('.box')).toContainText('<img');
  expect(await page.evaluate(() => window.hacked)).toBeUndefined();
});

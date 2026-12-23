import { test, expect } from '@playwright/test';
import { open, login, write, add, box } from './helpers.js';

const layout = (page) => page.evaluate(() => [...document.querySelectorAll('.grid-stack-item')].map((e) => ['data-id', 'gs-x', 'gs-y', 'gs-w', 'gs-h'].map((a) => e.getAttribute(a)).join()).sort());

test('Z1 her kullanıcı yalnızca kendi tuvalini görür, yanlış PIN girmez', async ({ page }) => {
  await open(page);
  await login(page, 'Ayşe', '1111');
  await add(page, 'Not: yalnızca Ayşe görür');
  await page.click('#logout');
  await login(page, 'Mehmet', '2222');
  await expect(page.locator('.box')).toHaveCount(0);
  await page.click('#logout');
  await login(page, 'ayşe', '9999');
  await expect(page.locator('#login-error')).toContainText('PIN yanlış');
  await login(page, 'ayşe', '1111');
  await expect(page.locator('.box')).toHaveCount(1);
});

test('Z2-Z4 boş tuval, önizleme, Hayır yok eder, Evet saklar', async ({ page }) => {
  await open(page); await login(page);
  await expect(page.locator('.box')).toHaveCount(0);
  await write(page, 'Final sınavıma geri sayım koy');
  await expect(page.locator('.box.pending')).toHaveCount(1);
  await expect(page.locator('#ask')).toContainText('Saklayayım mı?');
  await page.click('#no');
  await expect(page.locator('.box')).toHaveCount(0);
  await write(page, 'Final sınavıma geri sayım koy');
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(0);
  await write(page, 'Final sınavıma geri sayım koy');
  await write(page, 'evet');
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(1);
});

test('Z5 ve Z7 sürükleme ve boyutlandırma yenilemeden sonra da kalır', async ({ page }) => {
  await open(page); await login(page);
  await add(page, 'Bugünkü yapılacaklarım: rapor yaz, markete git');
  await add(page, 'İstanbul hava durumu');
  const before = await layout(page);
  const b = box(page, 'hava durumu');
  const head = await b.locator('h2').boundingBox();
  await page.mouse.move(head.x + 20, head.y + 8); await page.mouse.down();
  await page.mouse.move(head.x + 250, head.y + 120, { steps: 12 }); await page.mouse.up();
  await b.hover();
  const r = await b.locator('.ui-resizable-se').boundingBox();
  await page.mouse.move(r.x + 9, r.y + 9); await page.mouse.down();
  await page.mouse.move(r.x + 230, r.y + 110, { steps: 12 }); await page.mouse.up();
  await page.waitForTimeout(400);
  const after = await layout(page);
  expect(after).not.toEqual(before);
  expect(Number(await b.getAttribute('gs-w'))).toBeGreaterThan(3);
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(2);
  expect(await layout(page)).toEqual(after);
  await page.click('#logout'); await login(page);
  expect(await layout(page)).toEqual(after);
});

test('Z5 klavyeyle taşıma ve boyutlandırma', async ({ page }) => {
  await open(page); await login(page);
  await add(page, 'Not: klavye');
  const b = box(page, 'Not');
  await b.locator('.box-head').focus();
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('Shift+ArrowDown');
  await expect(b).toHaveAttribute('gs-x', '1'); await expect(b).toHaveAttribute('gs-h', '3');
});

test('Z6 yazarak iyileştirme, reddetme, silme ve geri alma', async ({ page }) => {
  await open(page); await login(page);
  await add(page, '15 Ocak 09:00 final sınavı için geri sayım');
  await write(page, 'Geri sayıma ilerleme çubuğu ekle');
  await expect(page.locator('.bar')).toHaveCount(1);
  await page.click('#no');
  await expect(page.locator('.bar')).toHaveCount(0);
  await write(page, 'Geri sayıma ilerleme çubuğu ekle'); await page.click('#yes');
  await write(page, 'Geri sayımı büyüt');
  await page.click('#no');
  await expect(box(page, 'inal')).toHaveAttribute('gs-w', '4');
  await page.getByRole('button', { name: /yazarak değiştir/ }).click();
  await write(page, 'mavi yap'); await page.click('#yes');
  await page.reload();
  await expect(page.locator('.bar')).toHaveCount(1);
  await expect(page.locator('.tone-mavi')).toHaveCount(1);
  await write(page, 'geri sayımı sil'); await expect(page.locator('#ask')).toContainText('Sileyim mi?'); await page.click('#yes');
  await expect(page.locator('.box')).toHaveCount(0);
  await page.click('#say button');
  await expect(page.locator('.box')).toHaveCount(1);
  await page.getByRole('button', { name: /kutusunu sil/ }).click();
  await page.reload();
  await expect(page.locator('.box')).toHaveCount(0);
});

test('önizleme saklanmadan düzeltilebilir', async ({ page }) => {
  await open(page); await login(page);
  await write(page, 'Not: taslak'); await write(page, 'mavi yap');
  await expect(page.locator('.pending.tone-mavi')).toHaveCount(1);
  await page.click('#yes');
  await expect(page.locator('.box')).toHaveCount(1);
});

test('mektup kapalı durur, o ruh hali yazılınca açılır', async ({ page }) => {
  await open(page); await login(page);
  await add(page, 'Kötü hissettiğimde bana şunu göster: Bu da geçecek.');
  await expect(page.locator('.sealed')).toHaveCount(1);
  await expect(page.locator('#canvas')).not.toContainText('Bu da geçecek');
  await write(page, 'Bugün yorgunum'); await expect(page.locator('.sealed')).toHaveCount(1);
  await write(page, 'Bugün kötü hissediyorum');
  await expect(page.locator('#canvas')).toContainText('Bu da geçecek');
  await page.clock.setFixedTime(new Date('2026-12-24T09:00:00+03:00'));
  await page.reload();
  await expect(page.locator('.sealed')).toHaveCount(1);
});

test('alışkanlık ve telefon süresi cümleyle kaydedilir', async ({ page }) => {
  await open(page); await login(page);
  await add(page, 'Her gün 20 sayfa kitap okumak istiyorum');
  await add(page, 'Telefon kullanımımı günde 2 saate düşürmek istiyorum');
  await write(page, 'Bugün kitap okudum'); await expect(page.locator('.t-habit')).toContainText('1 gün üst üste');
  await write(page, 'Bugün telefonu 3 saat kullandım'); await expect(page.locator('.t-screentime')).toContainText('Hedefi 1 sa aştın');
});

test('doğum günü her yıl o gün öne çıkar', async ({ page }) => {
  await open(page); await login(page);
  await add(page, 'Annemin doğum günü 23 Aralık');
  await expect(page.locator('.today')).toContainText('Bugün');
  await page.clock.setFixedTime(new Date('2027-12-22T09:00:00+03:00')); await page.reload();
  await expect(page.locator('.today')).toHaveCount(0); await expect(page.locator('#summary')).toContainText('Yarın');
  await page.clock.setFixedTime(new Date('2027-12-23T09:00:00+03:00')); await page.reload();
  await expect(page.locator('.today')).toHaveCount(1);
});

test('dar ekran masaüstü düzenini bozmaz ve yatay taşma yapmaz', async ({ page }) => {
  await open(page); await login(page);
  for (const t of ['Not: bir', 'İstanbul hava durumu', 'Bugünün gündemi']) await add(page, t);
  const before = await layout(page);
  await page.setViewportSize({ width: 390, height: 800 });
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await add(page, 'Tokyo saati');
  await page.setViewportSize({ width: 1280, height: 860 }); await page.reload();
  await expect(page.locator('.box')).toHaveCount(4);
  const after = await layout(page);
  for (const b of before) expect(after).toContain(b);
});

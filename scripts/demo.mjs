// Demo videosunu çeker: BASE_URL=https://site.vercel.app node scripts/demo.mjs
// Gerçek arayüzü gerçek tıklamalarla kullanır; ffmpeg gerekir.
import { chromium } from '@playwright/test';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const URL_ = process.env.BASE_URL ?? 'http://localhost:3000';
const out = 'demo-out'; rmSync(out, { recursive: true, force: true }); mkdirSync(`${out}/f`, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, locale: 'tr-TR', timezoneId: 'Europe/Istanbul' });
const wait = (ms) => page.waitForTimeout(ms);

await page.addInitScript(() => addEventListener('DOMContentLoaded', () => {
  const c = document.createElement('div'); c.id = '__cap';
  c.style.cssText = 'position:fixed;left:0;right:0;top:0;z-index:9999;background:#1b2a49;color:#fff;font:600 21px/1.3 Barlow,sans-serif;padding:11px 26px;min-height:50px';
  c.textContent = sessionStorage.cap ?? ''; document.body.append(c); document.body.style.paddingTop = '50px';
  const m = document.createElement('div');
  m.style.cssText = 'position:fixed;z-index:10000;width:20px;height:20px;margin:-10px;border-radius:50%;background:rgb(47 116 208/.55);border:2px solid #fff;pointer-events:none;left:-40px';
  document.body.append(m); addEventListener('mousemove', (e) => { m.style.left = `${e.clientX}px`; m.style.top = `${e.clientY}px`; }, true);
}));
const cap = async (t) => { await page.evaluate((x) => { sessionStorage.cap = x; document.getElementById('__cap').textContent = x; }, t); await wait(1500); };
const click = async (sel) => { const l = typeof sel === 'string' ? page.locator(sel) : sel; const b = await l.boundingBox(); await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 14 }); await wait(250); await l.click(); };
const type = async (t) => { await page.locator('#intent').pressSequentially(t, { delay: 34 }); await wait(350); await page.keyboard.press('Enter'); await page.waitForSelector('#app:not(.busy)'); await wait(1300); };
const yes = async () => { await click('#yes'); await wait(900); };
const login = async (n, p) => { await page.locator('#name').pressSequentially(n, { delay: 60 }); await page.locator('#pin').pressSequentially(p, { delay: 60 }); await click('#login-form button'); await page.waitForSelector('#app:not([hidden])'); await wait(1000); };
const drag = async (a, dx, dy) => { const b = await a.boundingBox(); const x = b.x + Math.min(40, b.width / 2); const y = b.y + b.height / 2; await page.mouse.move(x, y, { steps: 12 }); await page.mouse.down(); await page.mouse.move(x + dx, y + dy, { steps: 40 }); await wait(250); await page.mouse.up(); await wait(900); };
const box = (t) => page.locator('.grid-stack-item', { has: page.locator('h2', { hasText: t }) });

await page.goto(URL_);
const cdp = await page.context().newCDPSession(page);
const frames = [];
cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { const f = `f/${String(frames.length).padStart(5, '0')}.jpg`; writeFileSync(`${out}/${f}`, Buffer.from(data, 'base64')); frames.push([f, metadata.timestamp]); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); });
await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 92 });

await cap('Bugün: boş bir sayfa, müşterinin niyetiyle ürüne dönüşüyor.'); await wait(1200);
await cap('Birinci müşteri: sınav dönemindeki bir öğrenci');
await login('Kübra', '1234');
await cap('Giriş yapıldı. Tuval bomboş, hazır hiçbir kutu yok.'); await wait(1500);
await cap('İhtiyacını yazıyor, kutu önizleme olarak geliyor.');
await type('15 Ocak 09:00 final sınavı için geri sayım'); await yes();
await type('Her gün 20 sayfa kitap okumak istiyorum'); await yes();
await cap('Kendine bir mektup bırakıyor. Zarf kapalı duracak.');
await type('Kötü hissettiğimde bana şunu göster: Bu da geçecek. Geçen dönem de zorlanmıştın, başardın.'); await yes(); await wait(700);
await cap('Bu kutuyu istemiyor: "Hayır" deyince kayboluyor.');
await type('Tokyo saati'); await click('#no'); await wait(1300);
await cap('Kutuyu taşıyıp büyütüyor.');
await drag(box('final').locator('h2'), 420, 100);
await box('final').hover(); await drag(box('final').locator('.ui-resizable-se'), 200, 10);
await cap('Var olan kutuyu yazarak iyileştiriyor.');
await type('Geri sayıma ilerleme çubuğu ekle'); await yes();
await cap('Gününü anlatması yeterli, sayfa kendini güncelliyor.');
await type('Bugün kitap okudum'); await wait(700);
await cap('Kötü bir gün geçiriyor. Mektup o gün açılıyor.');
await type('Bugün kötü hissediyorum'); await wait(3000);
await cap('Bir kutuyu siliyor.');
await type('Kitap alışkanlığını sil'); await yes(); await wait(600);
await cap('Sayfa yenileniyor: kutular aynı yerde ve boyutta.');
await page.reload(); await wait(2600);
await cap('İkinci müşteri: bir kafe sahibi. Aynı kod, aynı boş sayfa.');
await click('#logout'); await wait(700);
await login('Kafe', '5678'); await wait(1000);
await type('Bugünkü siparişler: 20 simit, 5 kilo süt, 2 paket kahve'); await yes();
await type('Haftalık ciro grafiği: Pzt 4200, Sal 3900, Çar 5100, Per 4800'); await yes();
await type('Not: Cuma günü kahve makinesinin bakımı var'); await yes();
await cap('Tek sistem, iki ihtiyaç, iki ayrı ürün.'); await wait(3200);

await cdp.send('Page.stopScreencast'); const end = Date.now() / 1000; await browser.close();
writeFileSync(`${out}/list.txt`, frames.map(([f, t], i) => `file '${f}'\nduration ${Math.max(0.01, (frames[i + 1]?.[1] ?? Math.max(end, t + 1)) - t).toFixed(4)}`).join('\n') + `\nfile '${frames.at(-1)[0]}'\n`);
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', `${out}/list.txt`, '-vf', 'fps=30,scale=1920:1080:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-movflags', '+faststart', `${out}/demo.mp4`]);
console.log(`${out}/demo.mp4`);

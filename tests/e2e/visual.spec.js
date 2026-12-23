import { test, expect } from '@playwright/test';
import { open, login, add, write } from './helpers.js';

test('sabit tuval durumu aynı görünür', async ({ page }) => {
  await open(page); await login(page);
  await expect(page).toHaveScreenshot('bos-tuval.png');
  for (const t of ['15 Ocak 09:00 final sınavı için geri sayım', 'Bugünkü yapılacaklarım: rapor yaz, markete git', 'Her gün 20 sayfa kitap okumak istiyorum',
    'Kötü hissettiğimde bana şunu göster: Bu da geçecek.', 'Telefon kullanımımı günde 2 saate düşürmek istiyorum', 'Annemin doğum günü 23 Aralık']) await add(page, t);
  await write(page, 'Bugün kitap okudum');
  await page.locator('#intent').blur();
  await page.evaluate(() => { document.getElementById('say').replaceChildren(); scrollTo(0, 0); });
  await page.waitForTimeout(500);
  await expect(page).toHaveScreenshot('dolu-tuval.png');
});

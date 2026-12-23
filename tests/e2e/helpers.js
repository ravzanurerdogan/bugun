export const NOW = new Date('2026-12-23T10:00:00+03:00');

export async function open(page, { ai = null, freeze = true } = {}) {
  if (freeze) await page.clock.setFixedTime(NOW);
  await page.route(/open-meteo\.com/, (r) => r.fulfill({ json: r.request().url().includes('geocoding')
    ? { results: [{ name: 'İstanbul', latitude: 41, longitude: 29 }] }
    : { current: { temperature_2m: 8.4, weather_code: 3 }, daily: { temperature_2m_max: [11], temperature_2m_min: [5] } } }));
  await page.route('**/api/news', (r) => r.fulfill({ json: { source: 'Örnek Kaynak', items: [{ title: 'Birinci başlık', url: 'https://example.com/1' }, { title: 'İkinci başlık', url: 'https://example.com/2' }] } }));
  if (ai) await page.route('**/api/intent', (r) => (r.request().method() === 'GET' ? r.fulfill({ json: { ready: true } }) : ai(r)));
  await page.goto('/');
}
export async function login(page, name = 'Deneme', pin = '1234') {
  await page.fill('#name', name);
  await page.fill('#pin', pin);
  await page.click('#login-form button');
  await page.waitForSelector('#app:not([hidden]), #login-error:not(:empty)');
}
export async function write(page, text) {
  await page.fill('#intent', text);
  await page.press('#intent', 'Enter');
  await page.waitForSelector('#app:not(.busy)');
}
export async function add(page, text) {
  await write(page, text);
  await page.click('#yes');
}
export const box = (page, title) => page.locator('.grid-stack-item', { has: page.locator('h2', { hasText: title }) });

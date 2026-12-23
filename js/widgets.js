// Katalogdaki her tür için elle yazılmış bileşen. Metinler yalnızca textContent ile basılır.
import { dayKey, daysUntilMonthDay, streak, lastDays, isRealStamp } from './dates.js';
import { MOOD_LABELS } from './schema.js';
import { apiUrl } from './config.js';
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (v !== undefined && v !== false) el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
const svg = (tag, props, ...kids) => {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
};
const num = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(n);
const dur = (m) => (m < 60 ? `${m} dk` : m % 60 ? `${Math.floor(m / 60)} sa ${m % 60} dk` : `${m / 60} sa`);
const longDate = (d, o = {}) => new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', ...o }).format(d);

// ctx: { now(), patch(alanlar), mood, openLetter() }
const R = {
  note: (b) => h('p', { class: 'prose' }, b.text),

  todo(b, ctx) {
    const set = (items) => ctx.patch({ items });
    const ul = h('ul', { class: 'todo' }, b.items.map((it, i) => h('li', {},
      h('label', {}, h('input', { type: 'checkbox', checked: it.done, onchange: (e) => set(b.items.map((x, j) => (j === i ? { ...x, done: e.target.checked } : x))) }), h('span', {}, it.text)),
      h('button', { class: 'mini', 'aria-label': `${it.text} maddesini sil`, onclick: () => set(b.items.filter((_, j) => j !== i)) }, '×'))));
    const input = h('input', { type: 'text', maxlength: 160, placeholder: 'Madde ekle', 'aria-label': `${b.title} için madde ekle` });
    const form = h('form', { class: 'inline', onsubmit: (e) => {
      e.preventDefault();
      if (input.value.trim() && b.items.length < 30) set([...b.items, { text: input.value.trim(), done: false }]);
    } }, input);
    return h('div', {}, ul, form);
  },

  countdown(b, ctx) {
    if (!b.target) {
      const input = h('input', { type: 'datetime-local', 'aria-label': 'Tarih ve saat' });
      return h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); if (isRealStamp(input.value)) ctx.patch({ target: input.value }); } },
        h('p', { class: 'dim' }, 'Ne zaman?'), input, h('button', { class: 'small' }, 'Tarihi kaydet'));
    }
    const t = new Date(b.target);
    const big = h('div', { class: 'big' });
    const bar = b.progress ? h('div', { class: 'bar' }, h('i')) : null;
    const tick = () => {
      const left = t - ctx.now();
      if (left <= 0) big.replaceChildren('Vakit geldi');
      else {
        const m = Math.floor(left / 6e4); const d = Math.floor(m / 1440); const hr = Math.floor((m % 1440) / 60);
        big.replaceChildren(...(d ? [String(d), h('small', {}, 'gün'), String(hr), h('small', {}, 'saat')] : [String(hr), h('small', {}, 'saat'), String(m % 60), h('small', {}, 'dakika')]));
      }
      if (bar) {
        const s = new Date(b.start ?? ctx.now()); const p = Math.min(100, Math.max(0, ((ctx.now() - s) / (t - s)) * 100)) || 0;
        bar.firstChild.style.width = `${Math.max(2, p)}%`;
        bar.setAttribute('role', 'progressbar'); bar.setAttribute('aria-valuenow', Math.round(p)); bar.setAttribute('aria-label', 'Geçen süre');
      }
    };
    tick();
    return h('div', { 'data-tick': '' }, Object.assign(big, { tick }), bar, h('p', { class: 'dim' }, longDate(t, { weekday: 'long', hour: '2-digit', minute: '2-digit' })));
  },

  birthday(b, ctx) {
    const n = daysUntilMonthDay(b.date, ctx.now());
    const [m, d] = b.date.split('-');
    const when = longDate(new Date(2024, m - 1, +d));
    return h('div', {}, h('div', { class: 'big' }, ...(n === 0 ? ['Bugün'] : n === 1 ? ['Yarın'] : [String(n), h('small', {}, 'gün sonra')])),
      h('p', { class: 'dim' }, n === 0 ? `${when}. Aramayı unutma.` : `Her yıl ${when}`), b.text && h('p', { class: 'prose' }, b.text));
  },

  letter(b, ctx) {
    if (ctx.mood === b.mood || ctx.opened) return h('div', { class: 'letter-open' }, h('p', { class: 'prose' }, b.text), h('p', { class: 'dim' }, 'Bunu kendine sen yazdın.'));
    return h('div', { class: 'sealed' }, h('p', {}, `${cap(MOOD_LABELS[b.mood])} hissettiğin gün açılır.`), h('button', { class: 'small', onclick: ctx.openLetter }, 'Şimdi aç'));
  },

  habit(b, ctx) {
    const now = ctx.now(); const today = dayKey(now); const done = new Set(b.done); const n = streak(b.done, now);
    const toggle = () => ctx.patch({ done: done.has(today) ? b.done.filter((x) => x !== today) : [...b.done, today] });
    return h('div', {}, b.text && h('p', { class: 'dim' }, b.text),
      h('ol', { class: 'week' }, lastDays(7, now).map((d) => h('li', { class: done.has(dayKey(d)) ? 'on' : '', 'aria-label': `${longDate(d)} ${done.has(dayKey(d)) ? 'yapıldı' : 'boş'}` }, new Intl.DateTimeFormat('tr-TR', { weekday: 'short' }).format(d)))),
      h('div', { class: 'row' }, h('button', { class: done.has(today) ? 'small on' : 'small', 'aria-pressed': String(done.has(today)), onclick: toggle }, done.has(today) ? 'Bugün yapıldı' : 'Bugün yaptım'),
        h('span', { class: 'dim' }, n ? `${n} gün üst üste` : 'İlk günün olsun')));
  },

  screentime(b, ctx) {
    const now = ctx.now(); const today = dayKey(now); const v = b.log[today];
    const days = lastDays(7, now).map((d) => ({ label: new Intl.DateTimeFormat('tr-TR', { weekday: 'short' }).format(d), value: b.log[dayKey(d)] ?? null }));
    const input = h('input', { type: 'number', min: 0, max: 1440, step: 1, inputmode: 'numeric', placeholder: 'dakika', 'aria-label': 'Bugünkü kullanım, dakika' });
    return h('div', { class: 'fill' },
      h('p', {}, v == null ? `Hedef günde ${dur(b.limit)}. Bugünü henüz yazmadın.` : v <= b.limit ? `Bugün ${dur(v)}. Hedefine ${dur(b.limit - v)} var.` : `Bugün ${dur(v)}. Hedefi ${dur(v - b.limit)} aştın.`),
      barChart(days, { limit: b.limit, fmt: dur, label: 'Son 7 gün telefon kullanımı' }),
      h('form', { class: 'inline', onsubmit: (e) => { e.preventDefault(); const n = input.valueAsNumber; if (Number.isInteger(n) && n >= 0 && n <= 1440) ctx.patch({ log: { ...b.log, [today]: n } }); } }, input, h('button', { class: 'small' }, 'Yaz')));
  },

  news: (b) => remote('Başlıklar geliyor', 'Haberler şu anda alınamadı.', getNews, (d) => h('div', {},
    h('ul', { class: 'news' }, d.items.map((n) => h('li', {}, extLink(n.url, n.title)))), h('p', { class: 'dim' }, `Kaynak: ${d.source}`))),

  weather: (b) => remote('Hava durumu geliyor', `${b.city} için hava durumu alınamadı.`, () => getWeather(b.city), (d) => h('div', {},
    h('div', { class: 'big' }, `${Math.round(d.temp)}°`, h('small', {}, d.text)), h('p', { class: 'dim' }, `${d.place}, bugün en az ${Math.round(d.min)}°, en çok ${Math.round(d.max)}°`))),

  clock(b, ctx) {
    const big = h('div', { class: 'big' });
    const opt = b.timezone ? { timeZone: b.timezone } : {};
    const tick = () => { big.textContent = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit', ...opt }).format(ctx.now()); };
    tick();
    return h('div', { 'data-tick': '' }, Object.assign(big, { tick }), h('p', { class: 'dim' }, longDate(ctx.now(), { weekday: 'long', ...opt })));
  },

  link: (b) => h('p', {}, extLink(b.url, b.text || new URL(b.url).hostname.replace(/^www\./, ''))),
  chart: (b) => h('div', { class: 'fill' }, (b.kind === 'line' ? lineChart : barChart)(b.points, { fmt: (v) => num(v) + (b.unit ? ` ${b.unit}` : ''), label: b.title })),
};
const cap = (s) => s[0].toLocaleUpperCase('tr') + s.slice(1);
const extLink = (url, text) => h('a', { href: url, target: '_blank', rel: 'noopener noreferrer' }, text);

function frame(points, label, fmt) {
  const desc = points.map((p) => `${p.label} ${p.value == null ? 'kayıt yok' : fmt(p.value)}`).join(', ');
  return svg('svg', { viewBox: '0 0 320 130', class: 'chart', role: 'img', 'aria-label': `${label}: ${desc}`, preserveAspectRatio: 'xMidYMid meet' });
}
const txt = (x, y, s, cls = '') => svg('text', { x, y, 'text-anchor': 'middle', class: cls }, s);
const tip = (el, s) => { el.append(svg('title', {}, s)); return el; };

function barChart(points, { limit, fmt, label }) {
  const s = frame(points, label, fmt);
  const max = Math.max(...points.map((p) => p.value ?? 0), limit ?? 0) || 1;
  const step = 320 / points.length; const w = Math.min(34, step * 0.62); const top = 18; const base = 108;
  const y = (v) => base - (v / max) * (base - top);
  const every = Math.ceil(points.length / 10);
  points.forEach((p, i) => {
    const cx = step * (i + 0.5);
    if (p.value != null) {
      s.append(tip(svg('rect', { x: cx - w / 2, y: Math.min(y(p.value), base - 2), width: w, height: Math.max(2, base - y(p.value)), class: limit && p.value > limit ? 'over' : 'mark' }), `${p.label}: ${fmt(p.value)}`));
      if (points.length <= 7) s.append(txt(cx, y(p.value) - 4, fmt(p.value), 'val'));
    }
    if (i % every === 0) s.append(txt(cx, 123, p.label, 'lab'));
  });
  if (limit) s.append(svg('line', { x1: 0, x2: 320, y1: y(limit), y2: y(limit), class: 'limit' }));
  return s;
}
function lineChart(points, { fmt, label }) {
  const s = frame(points, label, fmt);
  const max = Math.max(...points.map((p) => p.value)) || 1; const step = 320 / points.length;
  const at = points.map((p, i) => [step * (i + 0.5), 108 - (p.value / max) * 88]);
  s.append(svg('polyline', { points: at.map((a) => a.join()).join(' '), class: 'line' }));
  const every = Math.ceil(points.length / 10);
  points.forEach((p, i) => {
    s.append(tip(svg('circle', { cx: at[i][0], cy: at[i][1], r: 4, class: 'mark' }), `${p.label}: ${fmt(p.value)}`));
    if (points.length <= 7) s.append(txt(at[i][0], at[i][1] - 8, fmt(p.value), 'val'));
    if (i % every === 0) s.append(txt(at[i][0], 123, p.label, 'lab'));
  });
  return s;
}

function remote(wait, fail, load, draw) {
  const box = h('div', {});
  const go = async () => {
    box.replaceChildren(h('p', { class: 'dim' }, `${wait}…`));
    try { box.replaceChildren(draw(await load())); } catch (e) {
      box.replaceChildren(h('p', {}, e.friendly ?? fail), h('button', { class: 'small', onclick: go }, 'Yeniden dene'));
    }
  };
  go();
  return box;
}
const cache = new Map();
async function getJSON(url) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < 15 * 6e4) return hit.data;
  const r = await fetch(url, { signal: AbortSignal.timeout(12_000) });
  if (!r.ok) throw new Error(String(r.status));
  const data = await r.json();
  cache.set(url, { at: Date.now(), data });
  return data;
}
async function getNews() {
    const d = await getJSON(apiUrl('api/news'));
  if (!Array.isArray(d.items) || !d.items.length) throw new Error('boş');
  return { source: String(d.source), items: d.items.filter((n) => /^https?:\/\//.test(n.url)).slice(0, 6) };
}
const WMO = [[0, 'açık'], [2, 'az bulutlu'], [3, 'bulutlu'], [48, 'sisli'], [57, 'çiseleyen yağmur'], [67, 'yağmurlu'], [77, 'karlı'], [82, 'sağanak'], [86, 'kar sağanağı'], [99, 'fırtına']];
async function getWeather(city) {
  const g = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=tr&name=${encodeURIComponent(city)}`);
  const p = g.results?.[0];
  if (!p) throw Object.assign(new Error(), { friendly: `"${city}" adında bir yer bulunamadı.` });
  const w = await getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${p.latitude}&longitude=${p.longitude}&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`);
  return { place: p.name, temp: w.current.temperature_2m, text: WMO.find(([c]) => w.current.weather_code <= c)?.[1] ?? '', min: w.daily.temperature_2m_min[0], max: w.daily.temperature_2m_max[0] };
}

export function renderBody(box, ctx) {
  try { return R[box.type](box, ctx); } catch (e) {
    console.error(e);
    return h('p', {}, 'Bu kutu gösterilemedi. Silip yeniden oluşturabilirsin.');
  }
}

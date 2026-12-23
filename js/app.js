import { signIn, signOut, currentUser, loadCanvas, saveCanvas, loadKey, saveKey } from './store.js';
import { decide, engineName } from './engine.js';
import { renderBody, h } from './widgets.js';
import { dayKey, localStamp, daysUntilMonthDay } from './dates.js';
import { MOOD_LABELS } from './schema.js';

const $ = (id) => document.getElementById(id);
const now = () => new Date();
const COLS = 12;

let user, boxes, moods, grid;
let pending = null; // { mode: 'create'|'update'|'delete', box, before? }
let selectedId = null;
let busy = false;
let opened = new Set();
let shownDay;

/* ---------- Giriş ---------- */
$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const btn = e.submitter ?? $('login-form').querySelector('button');
  btn.disabled = true;
  $('login-error').textContent = '';
  try {
    const r = await signIn($('name').value, $('pin').value);
    if (r.error) $('login-error').textContent = r.error;
    else { $('login-form').reset(); start(r.user); }
  } catch {
    $('login-error').textContent = 'Giriş yapılamadı. Sayfayı https adresinden açtığından emin ol.';
  } finally { btn.disabled = false; }
});
$('logout').addEventListener('click', () => {
  if (pending) resolvePending(false);
  signOut();
  location.reload();
});

function start(u) {
  user = u;
  const c = loadCanvas(u.id);
  ({ boxes, moods } = c);
  $('login').hidden = true;
  $('app').hidden = false;
  $('who').textContent = u.name;
  grid = GridStack.init({
    column: COLS, cellHeight: 92, margin: 7, float: true, handle: '.box-head',
    resizable: { handles: 'e,se,s,sw,w' }, columnOpts: { breakpoints: [{ w: 760, c: 1 }] },
  }, '#canvas');
  grid.on('change', syncLayout);
  boxes.forEach(mount);
  renderDay();
  updateEngineLabel();
  if (c.dropped) say(`${c.dropped} kutu bozuk kaydedilmiş, onları atlayıp gerisini açtım.`, 'warn');
  $('intent').focus();
}

/* ---------- Tuval ---------- */
const byId = (id) => boxes.find((b) => b.id === id);
const elOf = (id) => grid.getGridItems().find((el) => el.dataset.id === id);

function save() {
  if (!saveCanvas(user.id, { boxes, moods })) say('Değişiklik kaydedilemedi, tarayıcının depolama alanı dolu ya da kapalı.', 'warn');
  renderDay();
}

function syncLayout() {
  // Dar ekranda tek sütuna dizilir; masaüstü düzeni o sırada değiştirilmez.
  if (grid.getColumn() !== COLS || pending?.mode === 'update') return;
  for (const el of grid.getGridItems()) {
    const b = byId(el.dataset.id); const n = el.gridstackNode;
    if (b && n) Object.assign(b, { x: n.x, y: n.y, w: n.w ?? 1, h: n.h ?? 1 });
  }
  save();
}

function mount(box) {
  const el = h('div', { class: 'grid-stack-item', 'data-id': box.id, 'gs-w': box.w, 'gs-h': box.h, 'gs-min-w': 2,
    ...(box.x === undefined ? { 'gs-auto-position': 'true' } : { 'gs-x': box.x, 'gs-y': box.y }) }, h('div', { class: 'grid-stack-item-content' }));
  $('canvas').append(el);
  grid.makeWidget(el);
  paint(box);
  return el;
}

function paint(box) {
  const el = elOf(box.id);
  if (!el) return;
  const isPending = pending?.box.id === box.id;
  const today = box.type === 'birthday' && daysUntilMonthDay(box.date, now()) === 0;
  const content = el.querySelector('.grid-stack-item-content');
  content.className = `grid-stack-item-content box t-${box.type} tone-${box.tone}${isPending ? ' pending' : ''}${today ? ' today' : ''}${selectedId === box.id ? ' selected' : ''}`;
  const head = h('header', { class: 'box-head', tabindex: 0, role: 'group', 'aria-label': `${box.title}. Ok tuşlarıyla taşı, Shift ve ok tuşlarıyla boyutlandır.`, onkeydown: (e) => moveByKey(e, box.id) }, h('h2', {}, box.title));
  if (!isPending) {
    head.append(h('button', { class: 'mini', 'aria-label': `${box.title} kutusunu yazarak değiştir`, title: 'Yazarak değiştir', onclick: () => select(box.id) }, icon('M4 20l1-5L16 4l4 4L9 19z')),
      h('button', { class: 'mini', 'aria-label': `${box.title} kutusunu sil`, title: 'Sil', onclick: () => removeBox(box.id) }, icon('M5 5l14 14M19 5L5 19')));
  }
  const ctx = {
    now, mood: moods[dayKey(now())], opened: opened.has(box.id) || isPending,
    openLetter: () => { opened.add(box.id); paint(box); },
    patch: (p) => { Object.assign(box, p); paint(box); if (!isPending) save(); },
  };
  content.replaceChildren(head, h('div', { class: 'box-body' }, renderBody(box, ctx)));
}
function icon(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d); s.append(p);
  return s;
}

function moveByKey(e, id) {
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (!d || e.target !== e.currentTarget || grid.getColumn() !== COLS) return;
  e.preventDefault();
  const el = elOf(id); const n = el.gridstackNode;
  grid.update(el, e.shiftKey ? { w: Math.max(2, Math.min(COLS - n.x, n.w + d[0])), h: Math.max(1, Math.min(8, n.h + d[1])) } : { x: Math.max(0, Math.min(COLS - n.w, n.x + d[0])), y: Math.max(0, n.y + d[1]) });
}

function removeBox(id) {
  const b = byId(id);
  if (!b) return;
  if (pending) resolvePending(false);
  if (selectedId === id) select(null);
  boxes = boxes.filter((x) => x.id !== id);
  grid.removeWidget(elOf(id));
  save();
  say(`"${b.title}" silindi.`, '', { label: 'Geri al', run: () => { boxes.push(b); mount(b); save(); say(`"${b.title}" geri geldi.`); } });
}

function select(id) {
  const prev = selectedId;
  selectedId = id;
  for (const x of [prev, id]) if (x && byId(x)) paint(byId(x));
  $('chip').hidden = !id;
  if (id) { $('chip-text').textContent = `"${byId(id).title}" kutusunu değiştiriyorsun`; $('intent').focus(); }
  setPlaceholder();
}
$('chip-close').addEventListener('click', () => select(null));

/* ---------- Gün başlığı ---------- */
const fmt = (o) => new Intl.DateTimeFormat('tr-TR', o).format(now());
function renderDay() {
  const today = dayKey(now());
  shownDay = today;
  $('day').textContent = now().getDate();
  $('month').textContent = `${fmt({ month: 'long' })} ${now().getFullYear()}`;
  $('weekday').textContent = fmt({ weekday: 'long' });
  const parts = [];
  for (const b of boxes) {
    if (b.type !== 'birthday') continue;
    const n = daysUntilMonthDay(b.date, now());
    if (n <= 7) parts.push(n === 0 ? `Bugün: ${b.title}.` : n === 1 ? `Yarın: ${b.title}.` : `${n} gün sonra: ${b.title}.`);
  }
  const habits = boxes.filter((b) => b.type === 'habit' && !b.done.includes(today)).length;
  const open = boxes.filter((b) => b.type === 'todo').reduce((s, b) => s + b.items.filter((i) => !i.done).length, 0);
  if (habits) parts.push(`${habits} alışkanlık seni bekliyor.`);
  if (open) parts.push(`Listelerinde ${open} iş var.`);
  if (moods[today]) parts.push(`Bugün kendini ${MOOD_LABELS[moods[today]]} hissediyorsun.`);
  $('summary').textContent = parts.join(' ');
  $('starters').hidden = boxes.length > 0 || !!pending;
}
setInterval(() => {
  if (!user) return;
  document.querySelectorAll('[data-tick] .big').forEach((el) => el.tick?.());
  if (dayKey(now()) !== shownDay) { opened = new Set(); boxes.forEach(paint); renderDay(); }
}, 1000);

/* ---------- Mesaj ve onay ---------- */
let sayTimer;
function say(text, kind = '', action) {
  clearTimeout(sayTimer);
  $('say').className = kind;
  $('say').replaceChildren(h('span', {}, text), action ? h('button', { class: 'small', onclick: action.run }, action.label) : '');
  if (!kind && !action) sayTimer = setTimeout(() => $('say').replaceChildren(), 7000);
}
function setPlaceholder() {
  $('intent').placeholder = pending ? 'Evet, hayır ya da düzeltmeni yaz' : selectedId ? 'Neyi değiştireyim?' : 'Bugün neyi görmek istersin?';
}
const QUESTION = { create: 'Saklayayım mı?', update: 'Böyle saklayayım mı?', delete: 'Sileyim mi?' };
function ask(message) {
  $('ask').hidden = false;
  $('ask-message').textContent = message;
  $('ask-question').textContent = QUESTION[pending.mode];
  $('yes').textContent = pending.mode === 'delete' ? 'Evet, sil' : 'Evet, sakla';
  setPlaceholder();
  renderDay();
}
$('yes').addEventListener('click', () => resolvePending(true));
$('no').addEventListener('click', () => resolvePending(false));

function resolvePending(yes) {
  const p = pending;
  if (!p) return;
  pending = null;
  $('ask').hidden = true;
  const el = elOf(p.box.id);
  if (p.mode === 'delete') {
    if (yes) removeBox(p.box.id); else { paint(p.box); say('Kutu yerinde duruyor.'); }
  } else if (p.mode === 'create') {
    if (yes) {
      if (p.box.type === 'countdown') p.box.start = localStamp(now());
      if (grid.getColumn() === COLS) { const n = el.gridstackNode; Object.assign(p.box, { x: n.x, y: n.y, w: n.w, h: n.h }); }
      else Object.assign(p.box, { x: 0, y: boxes.reduce((m, b) => Math.max(m, b.y + b.h), 0) });
      boxes.push(p.box);
      paint(p.box); save(); say('Saklandı. Başlığından tutup taşıyabilir, köşesinden büyütebilirsin.');
    } else { grid.removeWidget(el); say('Tamam, saklamadım.'); }
  } else {
    if (yes) { boxes = boxes.map((b) => (b.id === p.box.id ? p.box : b)); paint(p.box); syncLayout(); save(); say('Değişiklik saklandı.'); }
    else { relayout(); paint(p.before); say('Eski haline döndü.'); }
    select(null);
  }
  setPlaceholder();
  renderDay();
}
function relayout() {
  if (grid.getColumn() !== COLS) return;
  const saved = structuredClone(boxes);
  grid.off('change');
  grid.batchUpdate();
  for (const b of saved) { const el = elOf(b.id); if (el) grid.update(el, { x: b.x, y: b.y, w: b.w, h: b.h }); }
  grid.batchUpdate(false);
  grid.on('change', syncLayout);
}

/* ---------- Niyet ---------- */
const YES = /^(evet|sakla|olur|tamam|kaydet|evet sakla|evet sil)[.!]?$/;
const NO = /^(hayır|yok|istemem|saklama|vazgeç|hayir)[.!]?$/;
const CRISIS = /intihar|canıma kıy|kendimi öldür|kendime zarar|ölmek istiyorum|yaşamak istemiyorum/;

$('intent-form').addEventListener('submit', (e) => { e.preventDefault(); submit($('intent').value); });
$('starters').addEventListener('click', (e) => { if (e.target.matches('button')) { $('intent').value = e.target.textContent; submit(e.target.textContent); } });

async function submit(value) {
  const text = value.trim();
  if (!text || busy) return;
  const l = text.toLocaleLowerCase('tr');
  if (pending && (YES.test(l) || NO.test(l))) { $('intent').value = ''; return resolvePending(YES.test(l)); }
  if (CRISIS.test(l)) {
    $('intent').value = '';
    return say('Bunu yazman önemli. Şu an tehlikedeysen 112’yi ara ve güvendiğin birine yanında olmasını söyle. Bununla tek başına kalmak zorunda değilsin.', 'warn');
  }
  busy = true;
  $('app').classList.add('busy');
  $('send').disabled = true;
  say('Düşünüyorum…', 'wait');
  try {
    const all = pending && pending.mode !== 'delete' ? [...boxes.filter((b) => b.id !== pending.box.id), pending.box] : boxes;
    const d = await decide({ text, now: localStamp(now()), boxes: all, selectedId, pendingId: pending?.box.id ?? null, key: loadKey(user.id) });
    $('intent').value = '';
    say(d.warning ? `${d.warning} Bu isteği yedek kurallarla karşıladım.` : '', d.warning ? 'warn' : '');
    apply(d);
  } catch (e) {
    console.error(e);
    say('Bir şeyler ters gitti ama kutuların güvende. Yeniden dener misin?', 'warn');
  } finally {
    busy = false;
    $('app').classList.remove('busy');
    $('send').disabled = false;
  }
}

function apply(d) {
  const tell = (m, action) => say([d.warning, m].filter(Boolean).join(' '), d.warning ? 'warn' : '', action);
  if (d.action === 'clarify') return tell(d.message);

  if (d.action === 'checkin') {
    moods[dayKey(now())] = d.mood;
    save();
    const letters = boxes.filter((b) => b.type === 'letter');
    letters.forEach(paint);
    const mine = letters.filter((b) => b.mood === d.mood);
    if (mine.length) {
      elOf(mine[0].id).scrollIntoView({ block: 'center', behavior: 'smooth' });
      return tell('Bugün için kendine bir mektup bırakmıştın, zarfı açtım.');
    }
    const kind = MOOD_LABELS[d.mood];
    return tell(`${d.message} İstersen böyle günler için kendine bir mektup bırak: "${kind[0].toLocaleUpperCase('tr') + kind.slice(1)} hissettiğimde bana şunu göster: …"`);
  }
  if (d.action === 'log') {
    const b = byId(d.targetId);
    if (!b) return tell('Önce kutuyu sakla, sonra kaydını yaz.');
    const today = dayKey(now()); const old = structuredClone(b);
    if (b.type === 'habit') { if (!b.done.includes(today)) b.done = [...b.done, today]; } else b.log = { ...b.log, [today]: d.minutes };
    paint(b); save();
    return tell(d.message || 'Bugüne yazdım.', { label: 'Geri al', run: () => { Object.assign(b, old); paint(b); save(); say('Geri alındı.'); } });
  }

  // Önizlemedeki yeni kutu düzeltiliyorsa aynı onay sürer.
  if (d.action === 'update' && pending?.mode === 'create' && d.targetId === pending.box.id) {
    Object.assign(pending.box, d.widget);
    grid.update(elOf(pending.box.id), { w: pending.box.w, h: pending.box.h });
    paint(pending.box);
    return ask(d.message);
  }
  if (d.action === 'delete' && pending?.mode === 'create' && d.targetId === pending.box.id) return resolvePending(false);
  if (pending) { const keep = d.warning; resolvePending(false); if (keep) say(keep, 'warn'); else say(''); }

  if (d.action === 'create') {
    const box = { id: crypto.randomUUID().slice(0, 8), ...d.widget };
    pending = { mode: 'create', box };
    mount(box).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    return ask(d.message);
  }
  const before = byId(d.targetId);
  if (!before) return tell('O kutuyu bulamadım, yeniden dener misin?');
  if (d.action === 'delete') { pending = { mode: 'delete', box: before }; paint(before); return ask(d.message); }
  const box = { ...before, ...d.widget, id: before.id };
  pending = { mode: 'update', box, before };
  if (box.w !== before.w || box.h !== before.h) grid.update(elOf(box.id), { w: box.w, h: box.h, x: Math.min(before.x, COLS - box.w) });
  paint(box);
  elOf(box.id).scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  ask(d.message);
}

/* ---------- Ses ---------- */
const SR = window.SpeechRecognition ?? window.webkitSpeechRecognition;
if (SR) {
  const mic = $('mic');
  mic.hidden = false;
  let rec = null;
  mic.addEventListener('click', () => {
    if (rec) return rec.stop();
    rec = new SR();
    rec.lang = 'tr-TR';
    rec.interimResults = true;
    let heard = '';
    rec.onresult = (e) => { heard = [...e.results].map((r) => r[0].transcript).join(''); $('intent').value = heard; };
    rec.onerror = (e) => { if (e.error !== 'aborted') say(e.error === 'not-allowed' ? 'Mikrofon izni verilmedi. Yazarak devam edebilirsin.' : 'Seni duyamadım, yeniden dener misin?', 'warn'); heard = ''; };
    rec.onend = () => { rec = null; mic.classList.remove('on'); mic.setAttribute('aria-pressed', 'false'); if (heard) submit(heard); };
    rec.start();
    mic.classList.add('on');
    mic.setAttribute('aria-pressed', 'true');
  });
}

/* ---------- Ayarlar ---------- */
async function updateEngineLabel() {
  $('engine').textContent = { kendi: 'Gemini (senin anahtarın)', sunucu: 'Gemini', yerel: 'Yedek kurallar' }[await engineName(loadKey(user.id))];
}
$('settings-open').addEventListener('click', () => { $('key').value = loadKey(user.id); $('settings').showModal(); });
$('settings-form').addEventListener('submit', () => {
  if (!saveKey(user.id, $('key').value.trim())) say('Anahtar kaydedilemedi.', 'warn');
  updateEngineLabel();
});
$('settings-close').addEventListener('click', () => $('settings').close());

const u = currentUser();
if (u) start(u); else { $('login').hidden = false; $('name').focus(); }

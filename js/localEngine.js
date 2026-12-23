// Yedek motor: anahtar yoksa ya da yapay zekâ yanıt vermezse basit Türkçe kurallarla karar üretir.
// Aynı sözleşmeyi kullanır; çıktısı da validateDecision'dan geçer.
import { addDays, localStamp } from './dates.js';

const low = (s) => s.toLocaleLowerCase('tr');
const cap = (s) => (s ? s[0].toLocaleUpperCase('tr') + s.slice(1) : s);
const MONTHS = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık'];
const DAYS = ['pazar', 'pazartesi', 'salı', 'çarşamba', 'perşembe', 'cuma', 'cumartesi'];
const NB = '(?<![\\p{L}\\d])';
const NE = '(?![\\p{L}\\d])';
const rx = (src, f = 'u') => new RegExp(src, f);
const has = (s, src) => rx(src).test(s);

const DATE_RX = rx(`${NB}(\\d{1,2})\\s+(${MONTHS.join('|')})(?:['’]?\\p{L}*)?(?:\\s+(\\d{4}))?`);
const NUM_DATE_RX = /(?<!\d)(\d{1,2})[./](\d{1,2})(?:[./](\d{4}))?(?!\d)/;
const TIME_RX = /(?:saat\s*)?(?<!\d)([01]?\d|2[0-3]):([0-5]\d)(?!\d)|saat\s*([01]?\d|2[0-3])(?!\d)/;

function findMonthDay(s) {
  let m = DATE_RX.exec(s);
  if (m) return { d: +m[1], m: MONTHS.indexOf(m[2]) + 1, y: m[3] ? +m[3] : null };
  m = NUM_DATE_RX.exec(s);
  return m && +m[2] <= 12 ? { d: +m[1], m: +m[2], y: m[3] ? +m[3] : null } : null;
}

export function findDate(s, now) {
  const t = TIME_RX.exec(s);
  const h = t ? +(t[1] ?? t[3]) : 9;
  const min = t?.[2] ? +t[2] : 0;
  const at = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min);
  const md = findMonthDay(s);
  if (md) {
    const make = (y) => new Date(y, md.m - 1, md.d, h, min);
    let r = make(md.y ?? now.getFullYear());
    if (!md.y && r < now) r = make(now.getFullYear() + 1);
    return r.getDate() === md.d ? r : null;
  }
  if (has(s, 'yılbaşı|yeni yıl')) return new Date(now.getFullYear() + 1, 0, 1, 0, 0);
  const rel = /(\d{1,3})\s*(gün|hafta|ay)\s*(?:sonra|kaldı|var)/.exec(s);
  if (rel) return at(rel[2] === 'ay' ? new Date(now.getFullYear(), now.getMonth() + +rel[1], now.getDate()) : addDays(now, rel[1] * (rel[2] === 'hafta' ? 7 : 1)));
  if (has(s, `${NB}yarın`)) return at(addDays(now, 1));
  if (has(s, `${NB}bugün`) && t) return at(now);
  // Uzun adlar önce denenir: "cumartesi" içinde "cuma", "pazartesi" içinde "pazar" var.
  const wd = DAYS.map((n, i) => [n, i]).sort((a, b) => b[0].length - a[0].length).find(([n]) => has(s, NB + n));
  if (wd) return at(addDays(now, ((wd[1] - now.getDay() + 7) % 7) || 7));
  return null;
}

export function findMinutes(s) {
  const h = /(\d+(?:[.,]\d+)?)\s*(?:saat|sa(?!\p{L}))/u.exec(s);
  const m = /(\d+)\s*(?:dakika|dk)/.exec(s);
  if (!h && !m) return /yarım\s*saat/.test(s) ? 30 : null;
  return Math.round((h ? parseFloat(h[1].replace(',', '.')) * 60 : 0) + (h && /buçuk/.test(s) ? 30 : 0) + (m ? +m[1] : 0));
}

const MOOD_RX = [
  ['kotu', 'kötü|üzgün|mutsuz|moralim bozuk|canım sıkkın|berbat'],
  ['kaygili', 'kaygılı|endişeli|stresli|gergin|heyecanlı'],
  ['yorgun', 'yorgun|bitkin|halsiz|tükenmiş'],
  ['sakin', 'sakin|huzurlu|normal'],
  ['iyi', 'iyi|mutlu|harika|güzel|enerjik'],
];
const findMood = (s) => MOOD_RX.find(([, r]) => has(s, NB + `(?:${r})`))?.[0] ?? null;

const TONE_WORDS = { beyaz: 'beyaz', mavi: 'mavi', sarı: 'sari', pembe: 'pembe', yeşil: 'yesil' };
const TYPE_WORDS = {
  countdown: 'geri\\s*sayım|sayac|sayaç', todo: 'yapılacak|liste|alışveriş|sipariş', weather: 'hava',
  habit: 'alışkanlı', screentime: 'telefon|ekran süre', news: 'gündem|haber', letter: 'mektu', birthday: 'doğum gün|yıldönüm|yıl dönüm',
  clock: 'saat kutu|saati', link: 'link|bağlantı', chart: 'grafi', note: `${NB}not(?:u|um|lar)?`,
};
const splitItems = (s) => s.split(/\s*(?:,|;|\n|\s+ve\s+)\s*/u).map((x) => x.trim().replace(/[.!]+$/, '')).filter(Boolean).map((t) => ({ text: cap(t).slice(0, 160), done: false }));
const after = (s) => { const i = s.indexOf(':'); return i < 0 ? '' : s.slice(i + 1).trim(); };
const strip = (raw, words) => raw.replace(rx(`${NB}(?:${words})${NE}`, 'giu'), ' ').replace(/\s+/g, ' ').replace(/^[\s,.:'’-]+|[\s,.:'’-]+$/g, '');

function findTarget(s, boxes, selectedId, pendingId) {
  const byWord = (b) => has(s, TYPE_WORDS[b.type]);
  const byTitle = (b) => low(b.title).split(/\s+/).some((w) => w.length > 3 && has(s, NB + w.slice(0, Math.max(4, w.length - 2)).replace(/[^\p{L}\d]/gu, '.')));
  return boxes.find((b) => b.id === selectedId) ?? boxes.find((b) => byWord(b) && byTitle(b)) ?? boxes.findLast(byTitle) ?? boxes.findLast(byWord)
    ?? boxes.find((b) => b.id === pendingId) ?? null;
}

const EXAMPLES = '"Final sınavıma geri sayım koy" ya da "Her gün 20 sayfa kitap okumak istiyorum" gibi yazabilirsin.';
const clarify = (message) => ({ action: 'clarify', message });
const create = (widget, message) => ({ action: 'create', message, widget });

function editDecision(s, raw, ctx) {
  const t = findTarget(s, ctx.boxes, ctx.selectedId, ctx.pendingId);
  const upd = (widget, message) => ({ action: 'update', targetId: t.id, widget, message });

  if (has(s, `${NB}(?:sil|kaldır|çıkar)(?:elim|er misin|in)?${NE}`)) {
    return t ? { action: 'delete', targetId: t.id, message: `"${t.title}" kutusunu kaldırıyorum.` } : clarify('Hangi kutuyu kaldırayım? Adını yazman yeterli.');
  }
  if (!t) return null;
  if (has(s, 'büyüt|büyük yap|genişlet')) return upd({ w: Math.min(12, t.w + 2), h: Math.min(8, t.h + 1) }, 'Kutuyu büyüttüm.');
  if (has(s, 'küçült|küçük yap|daralt')) return upd({ w: Math.max(2, t.w - 1), h: Math.max(1, t.h - 1) }, 'Kutuyu küçülttüm.');
  const tone = Object.keys(TONE_WORDS).find((k) => has(s, `${NB}${k}(?:ya|ye)?\\s*(?:yap|olsun|boya|renk)`));
  if (tone) return upd({ tone: TONE_WORDS[tone] }, `Rengini ${tone} yaptım.`);
  const name = /(?:adını|başlığını|ismini)\s+["“]?(.+?)["”]?\s+(?:yap|koy|olarak)/iu.exec(raw);
  if (name) return upd({ title: cap(name[1]).slice(0, 80) }, 'Başlığı değiştirdim.');
  if (t.type === 'countdown' && has(s, 'ilerleme|çubu')) return upd({ progress: !has(s, 'kaldır|gizle') }, 'İlerleme çubuğu ekledim.');
  if (t.type === 'countdown' && has(s, 'tarih|değiştir|olsun|ertele')) {
    const d = findDate(s, ctx.now);
    if (d) return upd({ target: localStamp(d) }, 'Tarihi güncelledim.');
  }
  if (t.type === 'screentime' && has(s, 'hedef|sınır|olsun|düşür') && findMinutes(s)) return upd({ limit: findMinutes(s) }, 'Hedefini güncelledim.');
  if (t.type === 'chart' && has(s, 'çizgi')) return upd({ kind: 'line' }, 'Çizgi grafiğe çevirdim.');
  if (t.type === 'chart' && has(s, 'sütun|çubuk')) return upd({ kind: 'bar' }, 'Sütun grafiğe çevirdim.');
  if (t.type === 'todo' && has(s, `ekle${NE}`)) {
    const list = after(raw) || strip(raw.replace(/^.*?(?:listeme|listesine|listeye|listemize|yapılacaklara|yapılacaklarıma|alışverişe|siparişlere)\s+/iu, ''), 'ekle|bir de|lütfen');
    if (list) return upd({ items: [...(t.items ?? []), ...splitItems(list)] }, 'Listeye ekledim.');
  }
  if (t.type === 'note' && has(s, `ekle${NE}`)) return upd({ text: `${t.text}\n${after(raw) || strip(raw, 'notuma|nota|ekle')}` }, 'Nota ekledim.');
  return null;
}

function logDecision(s, ctx) {
  const phone = ctx.boxes.find((b) => b.type === 'screentime');
  const min = findMinutes(s);
  if (phone && min !== null && has(s, 'telefon|ekran') && has(s, 'kullandım|baktım|geçirdim|bugün') && !has(s, 'hedef|istiyorum|düşür|azalt')) {
    return { action: 'log', targetId: phone.id, minutes: min, message: min <= phone.limit ? 'Hedefinin içindesin.' : 'Bugün hedefi aştın, yarın yeni bir gün.' };
  }
  if (!has(s, `(?:dım|dim|dum|düm|tım|tim|tum|tüm)${NE}`)) return null;
  const words = (b) => low(`${b.title} ${b.text ?? ''}`).split(/[^\p{L}]+/u).filter((w) => w.length > 3 && !['gün', 'sayfa', 'dakika', 'sonra', 'önce'].includes(w));
  const habit = ctx.boxes.filter((b) => b.type === 'habit').find((b) => words(b).some((w) => has(s, NB + w.slice(0, Math.min(w.length, 4)))));
  return habit ? { action: 'log', targetId: habit.id, message: `"${habit.title}" bugün için işaretlendi.` } : null;
}

function createDecision(s, raw, now) {
  const mood = findMood(s);
  if (mood && has(s, 'hissetti[gğ]im|olduğum(?:da|\\s+zaman)|hissedersem|olursam')) {
    const text = after(raw) || /["“](.+)["”]/su.exec(raw)?.[1];
    if (!text) return clarify('O gün kendine ne söylemek istersin? Cümleni iki noktadan sonra yaz.');
    const label = { kotu: 'Kötü', kaygili: 'Kaygılı', yorgun: 'Yorgun', sakin: 'Sakin', iyi: 'İyi' }[mood];
    return create({ type: 'letter', title: `${label} günüm için`, mood, text }, 'Mektubunu zarfa koydum, o gün gelince açılacak.');
  }
  if (mood && has(s, 'hissediyorum|bugün|kendimi|çok|biraz|yım|yim|yum|yüm|ım$|im$') && s.length < 80 && !after(raw)) {
    return { action: 'checkin', mood, message: 'Söylediğin için sağ ol, bugüne not ettim.' };
  }
  const url = /(https?:\/\/\S+|(?<![\p{L}\d@])(?:[a-z0-9-]+\.)+(?:com|org|net|io|dev|app|edu|gov|tr|ai)(?:\/\S*)?)/iu.exec(raw)?.[0];
  if (url) {
    const full = /^https?:/i.test(url) ? url : `https://${url}`;
    const title = strip(raw.replace(url, ' '), 'linki?|linkini|bağlantı|bağlantısı|bağlantısını|ekle|koy|kısayol|kısayolu|sitesi|sitesini|için|adresi|adresini');
    return create({ type: 'link', title: cap(title).slice(0, 80) || new URL(full).hostname.replace(/^www\./, ''), url: full }, 'Bağlantıyı hazırladım.');
  }
  if (has(s, 'doğum gün|yıldönüm|yıl dönüm')) {
    const md = findMonthDay(s);
    if (!md) return clarify('Hangi gün? "14 Mart" gibi yazman yeterli.');
    const who = strip(raw.replace(rx(DATE_RX.source, 'giu'), ' ').replace(NUM_DATE_RX, ' '), 'ekle|koy|hatırlat|her yıl|her sene|unutmayayım');
    return create({ type: 'birthday', title: cap(who).slice(0, 80), date: `${String(md.m).padStart(2, '0')}-${String(md.d).padStart(2, '0')}` }, 'Her yıl o gün sana hatırlatacağım.');
  }
  const points = [...(after(raw) || raw).matchAll(/([\p{L}][\p{L} .]*?|\d{4})\s*[=:]?\s+(\d+(?:[.,]\d+)?)(?=\s*(?:,|;|$|\n|ve\s))/gu)].map((m) => ({ label: cap(m[1].replace(/^ve\s+/, '').trim()).slice(0, 20), value: parseFloat(m[2].replace(',', '.')) }));
  if (has(s, 'grafi')) {
    if (points.length < 2) return clarify('Grafik için sayılar lazım. "Ciro grafiği: Pzt 1200, Sal 950, Çar 1400" gibi yaz.');
    const title = cap(strip(raw.split(':')[0], 'yap|çiz|oluştur|koy|ekle|bana|çizgi|sütun')).slice(0, 80);
    return create({ type: 'chart', title: title || 'Grafik', points, kind: has(s, 'çizgi') ? 'line' : 'bar' }, 'Grafiğini çizdim.');
  }
  if (has(s, 'telefon|ekran süre') && has(s, 'azalt|düşür|kullanım|süre|takip|sınır|az ')) {
    return create({ type: 'screentime', title: 'Telefon kullanımım', limit: Math.min(1440, Math.max(5, findMinutes(s) ?? 120)) }, findMinutes(s) ? 'Her akşam süreni yaz, haftanı birlikte görelim.' : 'Günlük hedefi 2 saat koydum, istersen değiştir.');
  }
  if (has(s, 'geri\\s*sayım|kaç gün|ne kadar kaldı|sayaç')) {
    const d = findDate(s, now);
    let title = strip(raw.replace(rx(DATE_RX.source, 'giu'), ' ').replace(NUM_DATE_RX, ' ').replace(rx(TIME_RX.source, 'giu'), ' '),
      'geri\\s*sayım|geri\\s*sayımı|sayaç|sayacı|koy|ekle|yap|başlat|kaç gün kaldı|kaç gün|ne kadar kaldı|için|bir|saat|yarın|bana');
    title = title.replace(/(sınav)(?:ıma|ına|a)$/iu, '$1ı').replace(/(\p{L}{3,})['’](?:e|a|ye|ya)$/u, '$1');
    return create({ type: 'countdown', title: cap(title).slice(0, 80) || 'Geri sayım', ...(d ? { target: localStamp(d) } : {}) }, d ? 'Geri sayımı başlattım.' : 'Hazır, tarihini kutudan seçebilirsin.');
  }
  if (has(s, 'hava')) {
    const city = strip(raw, "hava|havası|durumu|durumunu|nasıl|bugün|göster|ekle|koy|bana|için|['’]?(?:da|de|ta|te|un|ın|in|ün|nın|nin)|olacak|kutusu").replace(/['’]\p{L}+$/u, '');
    return city ? create({ type: 'weather', title: `${cap(city)} hava durumu`.slice(0, 80), city: cap(city).slice(0, 60) }, 'Hava durumunu getiriyorum.') : clarify('Hangi şehir için?');
  }
  if (has(s, 'gündem|haber')) return create({ type: 'news', title: 'Bugünün gündemi' }, 'Başlıkları getiriyorum.');
  if (has(s, 'yapılacak|liste|alışveriş|sipariş|to-?do')) {
    const items = splitItems(after(raw));
    const head = strip(raw.split(':')[0], 'ekle|koy|yap|oluştur|bana|bir|hazırla');
    return create({ type: 'todo', title: cap(head).slice(0, 80) || 'Yapılacaklar', items }, items.length ? 'Listeni hazırladım.' : 'Boş listen hazır, kutudan ekleyebilirsin.');
  }
  if (has(s, 'her gün|her sabah|her akşam|alışkanlı')) {
    const title = strip(raw, 'her gün|alışkanlık|alışkanlığı|alışkanlığım|haline getirmek|edinmek|oluşturmak|kazanmak|istiyorum|oluştur|ekle|takip et|için|bir|kendime');
    return title ? create({ type: 'habit', title: cap(title).slice(0, 80) }, 'Her gün işaretle, serin büyüsün.') : clarify('Hangi alışkanlığı edinmek istiyorsun?');
  }
  if (has(s, `^saat${NE}|saat kaç|${NB}saati${NE}|saat (?:koy|ekle|göster)`)) {
    const zones = { tokyo: 'Asia/Tokyo', londra: 'Europe/London', 'new york': 'America/New_York', berlin: 'Europe/Berlin', paris: 'Europe/Paris', dublin: 'Europe/Dublin' };
    const z = Object.keys(zones).find((k) => s.includes(k));
    return create({ type: 'clock', title: z ? `${cap(z)} saati` : 'Saat', ...(z ? { timezone: zones[z] } : {}) }, 'Saati koydum.');
  }
  const note = /^\s*not(?:\s+(?:al|ekle|yaz))?\s*[:,-]?\s+(.+)$/isu.exec(raw)?.[1] ?? (has(s, 'hatırlat|unutma|not al') ? after(raw) || raw : null);
  if (note) return create({ type: 'note', title: 'Not', text: note.slice(0, 1200) }, 'Notunu aldım.');
  return null;
}

export function decideLocally({ text, now, boxes = [], selectedId = null, pendingId = null }) {
  const raw = text.trim();
  const s = low(raw);
  const ctx = { now: typeof now === 'string' ? new Date(now) : now, boxes, selectedId, pendingId };
  const editing = boxes.length > 0 && (selectedId || !/:/.test(raw) || has(s, `ekle${NE}`));
  const isLetter = findMood(s) && has(s, 'hissetti[gğ]im|olduğum(?:da|\\s+zaman)');
  return (!isLetter && logDecision(s, ctx)) || (!isLetter && editing && editDecision(s, raw, ctx)) || createDecision(s, raw, ctx.now)
    || clarify(`Bunu bir kutuya çeviremedim. ${EXAMPLES}`);
}

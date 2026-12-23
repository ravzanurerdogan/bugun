// Yapay zekâ ile uygulama arasındaki sözleşme.
// Model HTML ya da kod üretmez: bu katalogdan bir tür seçer ve alanlarını doldurur.
import { isRealStamp, isRealMonthDay } from './dates.js';

export class SchemaError extends Error {}

export const MOODS = ['iyi', 'sakin', 'yorgun', 'kaygili', 'kotu'];
export const MOOD_LABELS = { iyi: 'iyi', sakin: 'sakin', yorgun: 'yorgun', kaygili: 'kaygılı', kotu: 'kötü' };
export const TONES = ['beyaz', 'mavi', 'sari', 'pembe', 'yesil'];
export const ACTIONS = ['create', 'update', 'delete', 'checkin', 'log', 'clarify'];

// req: zorunlu alanlar, opt: isteğe bağlı alanlar, state: yalnızca kullanıcının değiştirdiği alanlar
export const CATALOG = {
  note: { size: [3, 2], req: ['text'], opt: [], state: [], hint: 'serbest metin notu' },
  todo: { size: [3, 3], req: [], opt: ['items'], state: [], hint: 'işaretlenebilir liste (yapılacaklar, alışveriş, sipariş)' },
  countdown: { size: [4, 2], req: [], opt: ['target', 'progress'], state: ['start'], hint: 'bir ana geri sayım; tarih söylenmediyse target boş bırakılır' },
  birthday: { size: [3, 2], req: ['date'], opt: ['text'], state: [], hint: 'her yıl tekrarlayan gün: doğum günü, yıldönümü' },
  letter: { size: [3, 2], req: ['mood', 'text'], opt: [], state: [], hint: 'kullanıcının belirli bir ruh hali için kendine yazdığı kapalı mektup' },
  habit: { size: [4, 2], req: [], opt: ['text'], state: ['done'], hint: 'her gün işaretlenen alışkanlık; text = ne zaman ve nerede yapılacağı' },
  screentime: { size: [4, 3], req: ['limit'], opt: [], state: ['log'], hint: 'telefon kullanımını azaltma hedefi; limit = günlük dakika' },
  news: { size: [4, 3], req: [], opt: [], state: [], hint: 'günün haber başlıkları, gündem' },
  weather: { size: [3, 2], req: ['city'], opt: [], state: [], hint: 'bir şehrin hava durumu' },
  clock: { size: [3, 2], req: [], opt: ['timezone'], state: [], hint: 'saat; timezone IANA adıdır' },
  link: { size: [3, 1], req: ['url'], opt: ['text'], state: [], hint: 'tek bir web bağlantısı' },
  chart: { size: [4, 3], req: ['points'], opt: ['kind', 'unit'], state: [], hint: 'kullanıcının verdiği sayıların grafiği' },
};
export const TYPES = Object.keys(CATALOG);

const str = (max) => (v, k) => {
  if (typeof v !== 'string') throw new SchemaError(`${k} metin olmalı`);
  const s = v.trim();
  if (!s) throw new SchemaError(`${k} boş olamaz`);
  if (s.length > max) throw new SchemaError(`${k} çok uzun`);
  return s;
};
const oneOf = (list) => (v, k) => {
  if (!list.includes(v)) throw new SchemaError(`${k} geçersiz`);
  return v;
};
const int = (min, max) => (v, k) => {
  if (!Number.isInteger(v) || v < min || v > max) throw new SchemaError(`${k} ${min}-${max} arasında tam sayı olmalı`);
  return v;
};
const list = (max, each) => (v, k) => {
  if (!Array.isArray(v) || v.length > max) throw new SchemaError(`${k} en çok ${max} öğelik liste olmalı`);
  return v.map((x) => each(x, k));
};
const bool = (v, k) => {
  if (typeof v !== 'boolean') throw new SchemaError(`${k} doğru/yanlış olmalı`);
  return v;
};
const obj = (v, k) => {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new SchemaError(`${k} nesne olmalı`);
  return v;
};
const day = (v, k) => {
  if (typeof v !== 'string' || !isRealStamp(`${v}T00:00`)) throw new SchemaError(`${k} geçerli bir gün olmalı`);
  return v;
};
const stamp = (v, k) => {
  if (typeof v !== 'string' || !isRealStamp(v)) throw new SchemaError(`${k} YYYY-AA-GGTSS:DD biçiminde gerçek bir tarih olmalı`);
  return v;
};

const FIELD = {
  title: str(80),
  tone: oneOf(TONES),
  w: int(2, 12),
  h: int(1, 8),
  text: str(1200),
  items: list(30, (x, k) => ({ text: str(160)(obj(x, k).text, k), done: x.done == null ? false : bool(x.done, k) })),
  target: stamp,
  start: stamp,
  progress: bool,
  date: (v, k) => {
    if (typeof v !== 'string' || !isRealMonthDay(v)) throw new SchemaError(`${k} AA-GG biçiminde olmalı`);
    return v;
  },
  mood: oneOf(MOODS),
  limit: int(5, 1440),
  city: str(60),
  timezone: (v, k) => {
    try { new Intl.DateTimeFormat('tr', { timeZone: str(60)(v, k) }); } catch { throw new SchemaError(`${k} geçersiz`); }
    return v;
  },
  url: (v, k) => {
    let u;
    try { u = new URL(str(500)(v, k)); } catch { throw new SchemaError(`${k} geçerli bir adres değil`); }
    if (!['https:', 'http:'].includes(u.protocol)) throw new SchemaError(`${k} yalnızca http(s) olabilir`);
    return u.href;
  },
  kind: oneOf(['bar', 'line']),
  unit: str(12),
  points: (v, k) => {
    const out = list(31, (x) => {
      if (typeof obj(x, k).value !== 'number' || !Number.isFinite(x.value) || x.value < 0) throw new SchemaError(`${k} değerleri sıfır ya da pozitif sayı olmalı`);
      return { label: str(20)(x.label, k), value: x.value };
    })(v, k);
    if (out.length < 2) throw new SchemaError(`${k} en az 2 değer içermeli`);
    return out;
  },
  done: list(4000, day),
  log: (v, k) => Object.fromEntries(Object.entries(obj(v, k)).slice(-4000).map(([d, m]) => [day(d, k), int(0, 1440)(m, k)])),
};
const BASE = ['title', 'tone', 'w', 'h'];
const STATE = ['start', 'done', 'log'];

/**
 * Kutu tanımını doğrular ve temiz bir kopya döndürür.
 * Bilinmeyen alan ve bozuk değer reddedilir; başka türe ait bilinen alanlar atılır.
 */
export function validateWidget(raw, { trusted = false } = {}) {
  obj(raw, 'kutu');
  const spec = Object.hasOwn(CATALOG, raw.type) ? CATALOG[raw.type] : null;
  if (!spec) throw new SchemaError(`bilinmeyen kutu türü: ${String(raw.type).slice(0, 30)}`);
  const allowed = [...BASE, ...spec.req, ...spec.opt, ...spec.state];
  const out = { type: raw.type };
  for (const [k, v] of Object.entries(raw)) {
    if (k === 'type' || v === null || v === undefined) continue;
    if (!Object.hasOwn(FIELD, k)) throw new SchemaError(`bilinmeyen alan: ${k.slice(0, 30)}`);
    if (!allowed.includes(k)) continue;
    if (STATE.includes(k) && !trusted) continue;
    out[k] = FIELD[k](v, k);
  }
  for (const k of ['title', ...spec.req]) if (out[k] === undefined) throw new SchemaError(`${k} eksik`);
  out.tone ??= 'beyaz';
  out.w ??= spec.size[0];
  out.h ??= spec.size[1];
  if (out.type === 'todo') out.items ??= [];
  if (out.type === 'chart') out.kind ??= 'bar';
  if (out.type === 'habit') out.done ??= [];
  if (out.type === 'screentime') out.log ??= {};
  return out;
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined));

/** Modelden gelen kararı doğrular. Güvenilmeyen girdi olduğu varsayılır. */
export function validateDecision(raw, boxes = []) {
  obj(raw, 'karar');
  for (const k of Object.keys(raw)) if (!['action', 'targetId', 'message', 'mood', 'minutes', 'widget'].includes(k)) throw new SchemaError(`bilinmeyen alan: ${k.slice(0, 30)}`);
  const action = oneOf(ACTIONS)(raw.action, 'action');
  const message = raw.message ? str(400)(raw.message, 'message') : '';
  const target = raw.targetId ? boxes.find((b) => b.id === raw.targetId) : null;
  const need = () => { if (!target) throw new SchemaError('hedef kutu bulunamadı'); return target; };

  switch (action) {
    case 'create':
      return { action, message, widget: validateWidget(raw.widget) };
    case 'update': {
      const t = need();
      const patch = clean(obj(raw.widget, 'widget'));
      if (patch.type && patch.type !== t.type) throw new SchemaError('bir kutunun türü değiştirilemez');
      for (const k of STATE) delete patch[k];
      const { id, x, y, ...current } = t;
      return { action, message, targetId: id, widget: validateWidget({ ...current, ...patch }, { trusted: true }) };
    }
    case 'delete':
      return { action, message, targetId: need().id };
    case 'checkin':
      return { action, message, mood: FIELD.mood(raw.mood, 'mood') };
    case 'log': {
      const t = need();
      if (t.type === 'habit') return { action, message, targetId: t.id };
      if (t.type === 'screentime') return { action, message, targetId: t.id, minutes: int(0, 1440)(raw.minutes, 'minutes') };
      throw new SchemaError('bu kutuya günlük kayıt girilemez');
    }
    default:
      if (!message) throw new SchemaError('message eksik');
      return { action, message };
  }
}

/** Gemini'ye verilen JSON şeması; yukarıdaki doğrulayıcının modele görünen yüzü. */
export const DECISION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ACTIONS },
    targetId: { type: 'string', description: 'update, delete ve log için var olan kutunun id değeri' },
    message: { type: 'string', description: 'Kullanıcıya tek kısa Türkçe cümle' },
    mood: { type: 'string', enum: MOODS, description: 'yalnızca checkin' },
    minutes: { type: 'integer', description: 'yalnızca screentime log' },
    widget: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: TYPES },
        title: { type: 'string' },
        tone: { type: 'string', enum: TONES },
        w: { type: 'integer', minimum: 2, maximum: 12 },
        h: { type: 'integer', minimum: 1, maximum: 8 },
        text: { type: 'string' },
        items: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, done: { type: 'boolean' } }, required: ['text'] } },
        target: { type: 'string', description: 'YYYY-MM-DDTHH:mm, yerel saat' },
        progress: { type: 'boolean' },
        date: { type: 'string', description: 'MM-DD' },
        mood: { type: 'string', enum: MOODS },
        limit: { type: 'integer', description: 'dakika' },
        city: { type: 'string' },
        timezone: { type: 'string' },
        url: { type: 'string' },
        kind: { type: 'string', enum: ['bar', 'line'] },
        unit: { type: 'string' },
        points: { type: 'array', items: { type: 'object', properties: { label: { type: 'string' }, value: { type: 'number' } }, required: ['label', 'value'] } },
      },
    },
  },
  required: ['action', 'message'],
};

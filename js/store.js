// Kullanıcı başına ayrı localStorage kaydı ve PIN'li yerel oturum.
import { validateWidget, MOODS } from './schema.js';

const P = 'bugun:v1:';
const get = (k) => { try { return JSON.parse(localStorage.getItem(P + k)); } catch { return null; } };
const set = (k, v) => { try { localStorage.setItem(P + k, JSON.stringify(v)); return true; } catch { return false; } };
const del = (k) => { try { localStorage.removeItem(P + k); } catch { /* depolama kapalı */ } };

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
async function hashPin(pin, saltHex) {
  const salt = Uint8Array.from(saltHex.match(/../g), (h) => parseInt(h, 16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 150_000 }, key, 256));
}

export const userId = (name) => name.trim().toLocaleLowerCase('tr');

/** Yeni ad hesap açar, var olan ad PIN ister. */
export async function signIn(name, pin) {
  const id = userId(name);
  if (id.length < 2 || id.length > 30) return { error: 'Adın 2-30 karakter olmalı.' };
  if (!/^\d{4,8}$/.test(pin)) return { error: 'PIN 4-8 rakam olmalı.' };
  const users = get('users') ?? {};
  const known = Object.hasOwn(users, id) ? users[id] : null;
  if (known) {
    if (await hashPin(pin, known.salt) !== known.hash) return { error: 'PIN yanlış. Bu ad bu tarayıcıda zaten kayıtlı.' };
  } else {
    const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
    users[id] = { name: name.trim(), salt, hash: await hashPin(pin, salt) };
    if (!set('users', users)) return { error: 'Tarayıcı kayıt tutmaya izin vermiyor. Gizli sekmeyi kapatıp yeniden dene.' };
  }
  set('session', id);
  return { user: { id, name: users[id].name } };
}
export function currentUser() {
  const id = get('session');
  const u = typeof id === 'string' ? get('users')?.[id] : null;
  return u ? { id, name: u.name } : null;
}
export const signOut = () => del('session');

export function loadCanvas(id) {
  const raw = get(`canvas:${id}`) ?? {};
  const boxes = [];
  let dropped = 0;
  for (const b of Array.isArray(raw.boxes) ? raw.boxes : []) {
    try {
      const { id: bid, x, y, ...w } = b;
      if (typeof bid !== 'string' || !Number.isInteger(x) || !Number.isInteger(y)) throw new Error('konum');
      boxes.push({ id: bid, x, y, ...validateWidget(w, { trusted: true }) });
    } catch { dropped++; }
  }
  if (dropped) set(`canvas:${id}:yedek`, raw);
  const moods = Object.fromEntries(Object.entries(raw.moods ?? {}).filter(([, m]) => MOODS.includes(m)));
  return { boxes, moods, dropped };
}
export const saveCanvas = (id, { boxes, moods }) => set(`canvas:${id}`, { boxes, moods });

export const loadKey = (id) => get(`key:${id}`) ?? '';
export const saveKey = (id, key) => (key ? set(`key:${id}`, key) : (del(`key:${id}`), true));

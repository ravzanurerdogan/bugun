// Bütün tarihler kullanıcının yerel saatine göre, saat dilimi eki olmadan tutulur.
const p2 = (n) => String(n).padStart(2, '0');

export const dayKey = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const monthDay = (d) => `${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
export const localStamp = (d) => `${dayKey(d)}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, d.getHours(), d.getMinutes());
const midnight = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function isRealStamp(s) {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)$/.exec(s);
  if (!m) return false;
  const d = new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5]);
  return localStamp(d) === s;
}

export function isRealMonthDay(s) {
  // 2024 artık yıl olduğu için 29 Şubat da geçerlidir.
  const m = /^(\d\d)-(\d\d)$/.exec(s);
  return !!m && monthDay(new Date(2024, m[1] - 1, +m[2])) === s;
}

/** Her yıl tekrarlayan bir güne kalan gün sayısı (bugünse 0). */
export function daysUntilMonthDay(md, now) {
  const [m, d] = md.split('-').map(Number);
  const today = midnight(now);
  let next;
  for (let y = now.getFullYear(); ; y++) {
    // Artık olmayan yılda 29 Şubat, 28 Şubat'ta kutlanır.
    next = new Date(y, m - 1, d);
    if (next.getMonth() !== m - 1) next = new Date(y, m, 0);
    if (next >= today) break;
  }
  return Math.round((next - today) / 864e5);
}

/** Bugünden (ya da bugün henüz işaretlenmediyse dünden) geriye kesintisiz gün sayısı. */
export function streak(done, now) {
  const set = new Set(done);
  let d = midnight(now);
  if (!set.has(dayKey(d))) d = addDays(d, -1);
  let n = 0;
  while (set.has(dayKey(d))) { n++; d = addDays(d, -1); }
  return n;
}

export const lastDays = (n, now) => Array.from({ length: n }, (_, i) => addDays(midnight(now), i - n + 1));

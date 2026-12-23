import test from 'node:test';
import assert from 'node:assert/strict';
import { daysUntilMonthDay, streak, isRealMonthDay } from '../../js/dates.js';
import { findDate } from '../../js/localEngine.js';
import { localStamp } from '../../js/dates.js';

const now = new Date(2026, 11, 23, 10);
test('yıllık gün: bugün, yarın, dün', () => {
  assert.equal(daysUntilMonthDay('12-23', now), 0);
  assert.equal(daysUntilMonthDay('12-24', now), 1);
  assert.equal(daysUntilMonthDay('12-22', now), 364);
});
test('29 Şubat artık olmayan yılda 28 Şubat sayılır', () => {
  assert.ok(isRealMonthDay('02-29'));
  assert.equal(daysUntilMonthDay('02-29', new Date(2027, 1, 28)), 0);
  assert.equal(daysUntilMonthDay('02-29', new Date(2028, 1, 28)), 1);
});
test('seri: bugün işaretlenmemişse dünden sayılır', () => {
  assert.equal(streak(['2026-12-21', '2026-12-22'], now), 2);
  assert.equal(streak(['2026-12-21', '2026-12-22', '2026-12-23'], now), 3);
  assert.equal(streak(['2026-12-20'], now), 0);
});
test('Türkçe tarih ifadeleri', () => {
  const f = (s) => { const d = findDate(s, now); return d && localStamp(d); };
  assert.equal(f('yarın saat 14:30'), '2026-12-24T14:30');
  assert.equal(f('3 gün sonra'), '2026-12-26T09:00');
  assert.equal(f('cumartesi'), '2026-12-26T09:00');
  assert.equal(f('cuma'), '2026-12-25T09:00');
  assert.equal(f('pazartesi'), '2026-12-28T09:00');
  assert.equal(f('5 ocak'), '2027-01-05T09:00');
  assert.equal(f('31.02'), null);
  assert.equal(f('bir gün'), null);
});

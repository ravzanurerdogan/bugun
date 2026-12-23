import test from 'node:test';
import assert from 'node:assert/strict';
import { validateWidget, validateDecision, SchemaError, CATALOG, DECISION_JSON_SCHEMA } from '../../js/schema.js';

const bad = (raw, re) => assert.throws(() => validateWidget(raw), (e) => e instanceof SchemaError && (!re || re.test(e.message)));

test('varsayılan boyut ve renk doldurulur', () => {
  assert.deepEqual(validateWidget({ type: 'note', title: 'A', text: 'b' }), { type: 'note', title: 'A', text: 'b', tone: 'beyaz', w: 3, h: 2 });
});
test('bozuk kutular reddedilir', () => {
  bad(null); bad([]); bad({ type: 'iframe', title: 'x' }, /bilinmeyen kutu/); bad({ type: '__proto__', title: 'x' });
  bad({ type: 'note', title: 'x' }, /text eksik/);
  bad({ type: 'note', title: 'x', text: 'y', html: '<b>' }, /bilinmeyen alan/);
  bad({ type: 'note', title: 'x', text: 'y', w: 99 }); bad({ type: 'note', title: 'x', text: 'y', w: '3' });
  bad({ type: 'countdown', title: 'x', target: '2027-02-30T09:00' }); bad({ type: 'countdown', title: 'x', target: 'yarın' });
  bad({ type: 'birthday', title: 'x', date: '13-01' }); bad({ type: 'chart', title: 'x', points: [{ label: 'a', value: 1 }] });
  bad({ type: 'clock', title: 'x', timezone: 'Mars/Base' });
});
test('tehlikeli bağlantılar reddedilir', () => {
  for (const url of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'x']) bad({ type: 'link', title: 'x', url });
});
test('model kullanıcı kayıtlarını (seri, süre) uyduramaz', () => {
  assert.deepEqual(validateWidget({ type: 'habit', title: 'x', done: ['2026-01-01'] }).done, []);
  assert.deepEqual(validateWidget({ type: 'habit', title: 'x', done: ['2026-01-01'] }, { trusted: true }).done, ['2026-01-01']);
});
const box = { id: 'a', x: 0, y: 0, ...validateWidget({ type: 'habit', title: 'Yürüyüş', done: ['2026-12-22'] }, { trusted: true }) };
test('güncelleme kaydı korur, türü değiştiremez', () => {
  const d = validateDecision({ action: 'update', message: 'ok', targetId: 'a', widget: { title: 'Koşu', done: [] } }, [box]);
  assert.equal(d.widget.title, 'Koşu'); assert.deepEqual(d.widget.done, ['2026-12-22']);
  assert.throws(() => validateDecision({ action: 'update', message: 'ok', targetId: 'a', widget: { type: 'note' } }, [box]), SchemaError);
});
test('bozuk kararlar reddedilir', () => {
  for (const d of [null, 'x', {}, { action: 'eval', message: 'x' }, { action: 'create', message: 'x' }, { action: 'delete', message: 'x', targetId: 'yok' },
    { action: 'checkin', message: 'x', mood: 'süper' }, { action: 'clarify', message: '' }, { action: 'log', message: 'x', targetId: 'a', extra: 1 }]) {
    assert.throws(() => validateDecision(d, [box]), SchemaError, JSON.stringify(d));
  }
});
test('modele verilen şema katalogla aynı türleri ve alanları bilir', () => {
  const p = DECISION_JSON_SCHEMA.properties.widget.properties;
  assert.deepEqual(p.type.enum, Object.keys(CATALOG));
  for (const s of Object.values(CATALOG)) for (const k of [...s.req, ...s.opt]) assert.ok(p[k], k);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { decideLocally } from '../../js/localEngine.js';
import { checkCase } from '../goldenCheck.js';

const g = JSON.parse(readFileSync(new URL('../golden.json', import.meta.url)));

for (const c of g.cases) {
  test(`golden: ${c.intent}`, () => {
    const input = { text: c.intent, now: g.now, boxes: c.context ? g.context : [] };
    const raw = decideLocally(input);
    checkCase(c, raw, g.context);
    assert.deepEqual(decideLocally(input), raw, 'aynı girdi aynı kararı vermeli');
  });
}

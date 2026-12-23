import assert from 'node:assert/strict';
import { validateDecision } from '../js/schema.js';

/** Kararı şemadan geçirir ve beklenen alanları karşılaştırır (fazladan alanlara izin verir). */
export function checkCase(c, raw, context) {
  const boxes = c.context ? context : [];
  const d = validateDecision(raw, boxes);
  const { widget, ...rest } = c.expect;
  for (const [k, v] of Object.entries(rest)) assert.deepEqual(d[k], v, k);
  for (const [k, v] of Object.entries(widget ?? {})) assert.deepEqual(d.widget[k], v, `widget.${k}`);
  for (const k of c.absent ?? []) assert.equal(d.widget[k], undefined, `${k} uydurulmamalı`);
  return d;
}

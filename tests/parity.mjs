import assert from 'node:assert/strict'
import { reference, baseline } from './reference.mjs'
import * as now from '../test-results/math.mjs'

const old = await reference()
const results = {}
function same(group, a, b, abs = 0, rel = 0) {
  const r = (results[group] ??= {
    absoluteTolerance: abs,
    relativeTolerance: rel,
    maxAbsoluteError: 0,
    values: 0,
  })
  if (typeof a === 'number' && typeof b === 'number') {
    r.values++
    if (Object.is(a, b)) return
    assert.ok(Number.isFinite(a) && Number.isFinite(b), group + ' mismatched nonfinite ' + a + ' / ' + b)
    const d = Math.abs(a - b)
    assert.ok(d <= abs + rel * Math.abs(a), group + ' ' + a + ' / ' + b)
    r.maxAbsoluteError = Math.max(r.maxAbsoluteError, d)
  } else if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    assert.equal(b?.length, a.length, group + ' length')
    for (let j = 0; j < a.length; j++) same(group, a[j], b[j], abs, rel)
  } else if (a && typeof a === 'object') {
    assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort(), group + ' fields')
    for (const key of Object.keys(a)) same(group, a[key], b[key], abs, rel)
  } else assert.deepEqual(b, a, group)
}
for (const bits of [1, 2, 8, 12, 16, 24, 32]) {
  for (const x of [-2, -1, -0.5, -1e-15, 0, 1e-15, 0.5, 1, 2])
    same('offset codes', old.offsetCode(x, bits), now.offsetCode(x, bits))
}
for (const n of [1, 13, 64, 257, 10001, 65536, 65537, 131071]) {
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos(i * 0.073) + Math.sin(i * 0.041) / 5)
  const im = Float64Array.from(re, (v) => v / 3)
  const x = re.slice(),
    y = im.slice()
  old.fft(re, im)
  now.fft(x, y)
  same('complex FFT', re, x, 1e-9, 1e-12)
  same('complex FFT', im, y, 1e-9, 1e-12)
}
console.log('Reference commit:', baseline)
console.table(results)

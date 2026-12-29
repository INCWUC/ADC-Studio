import assert from 'node:assert/strict'
import lzma from 'lzma'
import { inflateBundle } from '../_build/adc-boot.mjs'
import { adler32, decode, encode } from '../scripts/codec.mjs'
const inputs = [
  new Uint8Array(1),
  new TextEncoder().encode('ADC Studio · 线性度分析 '.repeat(3000)),
  Uint8Array.from({ length: 1024 * 18 }, (_, i) => i & 255),
  Uint8Array.from({ length: 5553 }, (_, i) => (i % 2 ? 0xff : 0)),
]
// Include new matches at varying distances, short repeats, and a mixture
// of incompressible bytes and repeated runs across dictionary windows.
let seed = 1245
for (const size of [2, 3, 4, 7, 30, 64, 129, 8193, 131071, 600003]) {
  const v = Uint8Array.from(
    { length: size },
    () => (seed = (Math.imul(seed, 1664525) + 1013904223) | 0) >>> 24,
  )
  if (size > 128) v.copyWithin(size >> 1, 0, Math.floor(size / 4))
  inputs.push(v)
}
for (const plain of inputs) {
  const encoded = Uint8Array.from(lzma.compress(plain, 3))
  const data = decode(encode(encoded), encoded.length)
  const out = new Uint8Array(plain.length)
  assert.ok(inflateBundle(data, out))
  assert.deepEqual(out, plain)
  assert.equal(adler32(out), adler32(plain))
  assert.equal(inflateBundle(data, new Uint8Array(plain.length - 1)), false)
  assert.equal(inflateBundle(data.slice(0, 17), out), false)
  if (encoded.length > 50) assert.equal(inflateBundle(data.slice(0, Math.floor(data.length / 2)), out), false)
  for (const i of [0, 4, 11, 13]) {
    const bad = data.slice()
    bad[i] ^= 127
    assert.equal(inflateBundle(bad, out), false)
  }
}
console.log('Boot decoder: bounded dictionary and output, truncation, binary round-trips', inputs.length)

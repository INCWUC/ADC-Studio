// Minimal level-5 dense matrices with an explicit storage type. This
// fixture is constructed independently of both readers and requires no
// MATLAB or optional Python dependency on CI.
import { deflateSync } from 'node:zlib'

const types = [
  [1, Int8Array, 8],
  [2, Uint8Array, 9],
  [3, Int16Array, 10],
  [4, Uint16Array, 11],
  [5, Int32Array, 12],
  [6, Uint32Array, 13],
  [7, Float32Array, 7],
  [9, Float64Array, 6],
  [12, BigInt64Array, 14],
  [13, BigUint64Array, 15],
]
function tag(type, bytes) {
  const out = Buffer.alloc(8 + (type === 15 ? bytes.length : Math.ceil(bytes.length / 8) * 8))
  out.writeUInt32LE(type)
  out.writeUInt32LE(bytes.length, 4)
  bytes.copy(out, 8)
  return out
}
const words = (...numbers) => {
  const buf = Buffer.alloc(4 * numbers.length)
  numbers.forEach((n, i) => buf.writeUInt32LE(n, 4 * i))
  return buf
}

export function* matSamples() {
  const head = Buffer.alloc(128)
  head.set([0, 1, 73, 77], 124)
  for (const [kind, ArrayType, id] of types) {
    const input = new ArrayType(130)
    for (let i = 0; i < input.length; i++) {
      const n = (i - 65) * 11
      input[i] = kind >= 12 ? BigInt(n) * 3000000000n : kind === 7 || kind === 9 ? n / 19 : n
    }
    const bytes = Buffer.from(input.buffer)
    for (const row of [true, false]) {
      const body = tag(
        14,
        Buffer.concat([
          tag(6, words(id, 0)),
          tag(5, row ? words(2, 65) : words(65, 2)),
          tag(1, Buffer.from('vectors')),
          tag(kind, bytes),
        ]),
      )
      const expected = Array.from({ length: 2 }, (_, j) => ({
        name: 'vectors [' + (j + 1) + ']',
        v: Float64Array.from({ length: 65 }, (_, k) => Number(input[row ? 2 * k + j : j * 65 + k])),
      }))
      for (const compressed of [false, true]) {
        const segment = compressed ? tag(15, deflateSync(body)) : body
        const data = Buffer.concat([head, segment, segment])
        yield { data, expected: [...expected, ...expected] }
      }
    }
  }
}

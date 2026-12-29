import { readMatrix } from '../_build/adc-kernel.mjs'
import { Unzlib } from 'fflate'
export type Column = {
  name: string
  v: Float64Array
  unit?: string
  clockOf?: number
  kind?: 'time' | 'logic' | 'bus' | 'real'
  scale?: number
  binary?: Float64Array
  binaryWidth?: number
  hex?: Float64Array
  packedWidth?: number
  source?: string
  implicit?: boolean
}
export const maxSamples = 2 ** 21

// fflate is shared with the spreadsheet exporter. Keep the bounded byte
// stream here so the MoonBit matrix reader has no codec dependency.
function inflate(bytes: Uint8Array, start: number, length: number, budget: number) {
  const parts: Uint8Array[] = []
  let size = 0
  const z = new Unzlib((chunk) => {
    size += chunk.length
    if (size > budget) throw Error('解压后超过 48 MB。')
    parts.push(chunk)
  })
  for (let i = 0; i < length; i += 8192)
    z.push(bytes.subarray(start + i, start + Math.min(length, i + 8192)), i + 8192 >= length)
  const out = new Uint8Array(size)
  let offset = 0
  for (const block of parts) {
    out.set(block, offset)
    offset += block.length
  }
  return out
}
export function parseMat(bytes: Uint8Array): Column[] {
  return readMatrix(bytes, inflate)
}

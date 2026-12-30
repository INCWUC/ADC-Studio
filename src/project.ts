import {
  sessionLimit,
  projectChecksum,
  projectReader,
  projectWriter,
  sameSamples,
  validTrace,
  validProject,
} from '../_build/adc-kernel.mjs'
import { makeDemo, type Source, type Params } from './dsp'
import { maxSamples } from './data'
import { type Plan } from './measure'
import { type DensityOptions } from './density'
import { checkSar, type SarConfig } from './sarCore'
import { checkDesign, checkLoop, type Design, type LoopConfig } from './nsLoop'
import { checkFir, type FirPlan } from './fir'
import { checkTones, twoTone, type TonePlan } from './tones'
import { validMapSettings } from './benchmark'
export const recordLimit = sessionLimit()
export type Snapshot = {
  sources: (Source & { initialParams?: Params })[]
  active: number
  page: string
  options: DensityOptions
  range?: [number, number]
  tools: Record<string, unknown>
  template?: Plan
  compact?: true
}
const checksum = (v: Float64Array) => projectChecksum(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
// These generators belong to the demo1 format. A new sequence needs a new ID.
const demoV1 = [() => makeDemo(0), () => makeDemo(1), () => makeDemo(2), twoTone]
function matchingDemo(s: Source) {
  if (s.capture || s.localFile || !(s.demo || s.example)) return
  for (const [id, create] of demoV1.entries()) {
    const example = create()
    if (example.name !== s.name) continue
    // Older projects store whole arrays. The name is only a candidate hint.
    const original = example.samples
    if (sameSamples(s.samples, original)) return id
  }
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('工程内容无效或版本不兼容。请使用 ADC Studio 保存的 .adcproj 工程或模板。')
}
// Blob parts stay on the browser side. The native writer accounts for
// shared references, payload order, byte offsets and the ADCP06 header.
export function prepareProject(snapshot: Snapshot) {
  const parts: BlobPart[] = []
  const writer = projectWriter()
  const ids = new WeakMap<File | Float64Array, number>()
  let next = 0
  function identity(value: File | Float64Array) {
    let id = ids.get(value)
    if (id === undefined) {
      id = next++
      ids.set(value, id)
    }
    return id
  }
  for (const s of snapshot.sources) {
    const example = matchingDemo(s)
    if (example !== undefined) writer.demo(identity(s.samples), example)
  }
  const manifest = JSON.stringify(snapshot, (_, value) => {
    if (value instanceof File || value instanceof Float64Array) {
      const file = value instanceof File
      const size = file ? value.size : value.byteLength
      const item = writer.reserve(identity(value), file ? 'file' : 'f64', size)
      if (!item) throw Error('工程中的文件数量或采样数组长度超出支持范围。')
      const { kind: adcBlock, index, offset } = item
      if (adcBlock === 'ref') return { adcBlock, index }
      if (adcBlock === 'demo1') return { adcBlock, id: index }
      parts.push(file ? value : (value as Float64Array<ArrayBuffer>))
      return {
        adcBlock,
        name: file ? value.name : undefined,
        sum: file ? undefined : checksum(value),
        offset,
        size,
      }
    }
    if (typeof value === 'number' && !Number.isFinite(value)) return { adcBlock: 'nan' }
    return value
  })
  const bytes = new TextEncoder().encode(manifest)
  const header = writer.header(bytes.length)
  if (!header) throw Error('工程索引过大，请减少批量文件数量。')
  return {
    size: header.length + bytes.length + writer.payload(),
    toBlob: () => new Blob([header, bytes, ...parts], { type: 'application/octet-stream' }),
  }
}
export function encodeProject(snapshot: Snapshot) {
  return prepareProject(snapshot).toBlob()
}
function validateTools(tools: Record<string, unknown>) {
  check(validMapSettings(tools))
  if (Object.hasOwn(tools, 'tone-plan')) checkTones(tools['tone-plan'] as TonePlan)
  if (Object.hasOwn(tools, 'fir-plan')) checkFir(tools['fir-plan'] as FirPlan)
  if (Object.hasOwn(tools, 'ns-design')) checkLoop(tools['ns-design'] as LoopConfig)
  if (Object.hasOwn(tools, 'roots')) checkDesign(tools.roots as Design)
  if (Object.hasOwn(tools, 'sar-lab')) checkSar(tools['sar-lab'] as SarConfig)
}
export async function decodeProject(file: Blob): Promise<Snapshot> {
  const head = await file.slice(0, 12).arrayBuffer()
  const reader = projectReader(new Uint8Array(head), file.size)
  check(reader)
  const pending: { chunk: Blob; arr: Float64Array; sum?: number }[] = []
  const parts: (File | Float64Array)[] = []
  const demos = new Map<number, Float64Array>()
  const s: Snapshot = JSON.parse(await file.slice(12, reader.begin).text(), (key, v) => {
    check(!['__proto__', 'prototype', 'constructor'].includes(key))
    if (!v?.adcBlock) return v
    if (v.adcBlock === 'nan') return NaN
    if (v.adcBlock === 'demo1') {
      check(reader.modern && Number.isInteger(v.id) && v.id >= 0 && v.id < demoV1.length)
      if (!demos.has(v.id)) demos.set(v.id, demoV1[v.id]().samples)
      return demos.get(v.id)
    }
    if (v.adcBlock === 'ref') {
      check(Number.isSafeInteger(v.index) && reader.allows(v.index))
      return parts[v.index]
    }
    check(typeof v.adcBlock === 'string' && Number.isSafeInteger(v.size) && Number.isSafeInteger(v.offset))
    if (v.adcBlock === 'f64') check(v.sum === undefined || Number.isInteger(v.sum))
    const offset = reader.take(v.adcBlock, v.offset, v.size, v.sum ?? 0, v.sum !== undefined)
    check(offset >= 0)
    const chunk = file.slice(offset, offset + v.size)
    if (v.adcBlock === 'file') {
      check(typeof v.name === 'string' && v.name.length <= 1024)
      const file = new File([chunk], v.name)
      parts.push(file)
      return file
    }
    const arr = new Float64Array(v.size / 8)
    parts.push(arr)
    pending.push({ chunk, arr, sum: v.sum })
    return arr
  })
  check(reader.complete() && validProject(s, !reader.empty() || demos.size > 0, maxSamples))
  validateTools(s.tools)
  // Only read sample data after the whole manifest has passed validation.
  // Keep one small transfer in flight even for eight full size acquisitions.
  const step = 1024 * 1024
  for (const { chunk, arr, sum } of pending) {
    for (let i = 0; i < chunk.size; i += step) {
      const bytes = await chunk.slice(i, i + step).arrayBuffer()
      arr.set(new Float64Array(bytes), i / Float64Array.BYTES_PER_ELEMENT)
    }
    if (sum !== undefined && checksum(arr) !== sum)
      throw Error('工程的采样值或时间轴校验失败，文件可能损坏。请使用其他副本。')
  }
  for (const src of s.sources) {
    check(validTrace(src.samples, false))
    const t = src.times
    if (t) check(validTrace(t, true))
  }
  return s
}

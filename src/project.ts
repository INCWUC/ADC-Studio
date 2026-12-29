import { adler32 } from '../scripts/codec.mjs'
import { makeDemo, valid, winTypes, type Source, type Params } from './dsp'
import { maxSamples } from './data'
import { modeNames, samplingNames, type CaptureRecord } from './capture'
import { type Plan, type BatchRow } from './measure'
import { defaultDensity, type DensityOptions } from './density'
import { type Style } from './figure'
import { checkSar, type SarConfig } from './sarCore'
import { checkDesign, checkLoop, oversampling, type Design, type LoopConfig } from './nsLoop'
import { checkFir, type FirPlan } from './fir'
import { checkTones, twoTone, type TonePlan } from './tones'
import { validMapSettings, mapKeys } from './benchmark'
export const recordLimit = 8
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
const checksum = (v: Float64Array) => adler32(new Uint8Array(v.buffer, v.byteOffset, v.byteLength))
const signature = 'ADCP06\r\n'
const limit = 8 * 1024 * 1024
// These generators belong to the demo1 format. A new sequence needs a new ID.
const demoV1 = [() => makeDemo(0), () => makeDemo(1), () => makeDemo(2), twoTone]
function matchingDemo(s: Source) {
  if (s.capture || s.localFile || !(s.demo || s.example)) return
  for (const [id, create] of demoV1.entries()) {
    const example = create()
    if (example.name !== s.name) continue
    // Older projects store whole arrays. The name is only a candidate hint.
    const original = example.samples
    if (s.samples.length === original.length && s.samples.every((x, i) => Object.is(x, original[i])))
      return id
  }
}
function check(ok: unknown): asserts ok {
  if (!ok) throw Error('工程内容无效或版本不兼容，请使用 ADC Studio v0.4 至 v0.6 系列保存的文件。')
}
// A bounded manifest followed by the original files and lossless Float64 buffers.
export function prepareProject(snapshot: Snapshot) {
  // Keep references until the user chooses Save. Computing the exact file
  // length should never allocate a copy of an imported sample buffer.
  const parts: BlobPart[] = []
  const seen = new Map<File | Float64Array, number>()
  const demos = new Map<Float64Array, number>()
  for (const s of snapshot.sources) {
    const id = matchingDemo(s)
    if (id !== undefined) demos.set(s.samples, id)
  }
  let offset = 0
  const manifest = JSON.stringify(snapshot, (_, value) => {
    if (value instanceof File || value instanceof Float64Array) {
      // Reference by identity only. Two user files can share a name and size.
      const index = seen.get(value)
      if (index !== undefined) return { adcBlock: 'ref', index }
      if (value instanceof Float64Array) {
        const id = demos.get(value)
        if (id !== undefined) return { adcBlock: 'demo1', id }
      }
      seen.set(value, parts.length)
      const file = value instanceof File
      const part = file ? value : (value as Float64Array<ArrayBuffer>)
      const size = file ? value.size : value.byteLength
      const entry = {
        adcBlock: file ? 'file' : 'f64',
        name: file ? value.name : undefined,
        sum: file ? undefined : checksum(value),
        offset,
        size,
      }
      offset += size
      parts.push(part)
      return entry
    }
    if (typeof value === 'number' && !Number.isFinite(value)) return { adcBlock: 'nan' }
    return value
  })
  const bytes = new TextEncoder().encode(manifest)
  if (bytes.length > limit) throw Error('工程索引过大，请减少批量文件数量。')
  const len = new Uint8Array(4)
  new DataView(len.buffer).setUint32(0, bytes.length, true)
  return {
    size: 12 + bytes.length + offset,
    toBlob: () => new Blob([signature, len, bytes, ...parts], { type: 'application/octet-stream' }),
  }
}
export function encodeProject(snapshot: Snapshot) {
  return prepareProject(snapshot).toBlob()
}
function validateParams(p: Params, length = maxSamples) {
  check(
    p &&
      winTypes.includes(p.win) &&
      Number.isFinite(p.fs) &&
      Number.isFinite(p.osr) &&
      (p.search === undefined || ['all', 'manual', 'band'].includes(p.search)) &&
      (p.fin === undefined || Number.isFinite(p.fin)) &&
      [p.frames, p.radius, p.dcBins].every((v) => v === undefined || Number.isInteger(v)),
  )
  check(!valid({ samples: { length } } as Source, p))
}
function validateCapture(c: CaptureRecord) {
  check(
    c &&
      typeof c.signal === 'string' &&
      Array.isArray(c.channels) &&
      c.channels.every((x) => typeof x === 'string') &&
      c.channels.length <= 64 &&
      typeof c.method === 'string' &&
      typeof c.axis === 'string',
  )
  check(Array.isArray(c.warnings) && c.warnings.every((x) => typeof x === 'string'))
  const s = c.settings
  check(
    s &&
      Object.hasOwn(modeNames, s.mode) &&
      Object.hasOwn(samplingNames, s.sampling) &&
      Array.isArray(s.mapping) &&
      s.mapping.every(Number.isInteger),
  )
  check(
    [
      s.fs,
      s.phaseSec,
      s.offset,
      s.normalizedBy,
      s.scale,
      s.osr,
      s.logic,
      s.threshold,
      c.count,
      c.start,
      c.end,
      c.deltaPct,
      c.minPeriod,
      c.maxPeriod,
      c.maxGap,
      c.near,
    ].every(Number.isFinite),
  )
  check(
    [s.bits, s.skip, s.stride, s.index, s.time, s.clock].every(Number.isInteger) &&
      s.bits >= 1 &&
      s.bits <= 32 &&
      s.fs > 0 &&
      s.stride >= 1,
  )
}
function validateTools(tools: Record<string, unknown>) {
  check(validMapSettings(tools))
  if (Object.hasOwn(tools, 'tone-plan')) checkTones(tools['tone-plan'] as TonePlan)
  if (Object.hasOwn(tools, 'fir-plan')) checkFir(tools['fir-plan'] as FirPlan)
  if (Object.hasOwn(tools, 'ns-design')) checkLoop(tools['ns-design'] as LoopConfig)
  if (Object.hasOwn(tools, 'roots')) checkDesign(tools.roots as Design)
  if (Object.hasOwn(tools, 'root-osr')) check(oversampling.includes(tools['root-osr'] as number))
  for (const [key, min, max] of [
    ['root-bits', 1, 16],
    ['ntf-level', -40, -0.5],
    ['search-max', 1.1, 6],
  ] as const) {
    if (!Object.hasOwn(tools, key)) continue
    const value = tools[key] as number
    check(
      Number.isFinite(value) &&
        value >= min &&
        value <= max &&
        (key !== 'root-bits' || Number.isInteger(value)),
    )
  }
  if (Object.hasOwn(tools, 'sar-lab')) checkSar(tools['sar-lab'] as SarConfig)
  for (const k of ['sar-training', 'sar-validation', 'sar-alignment'])
    if (tools[k] != null) check(tools[k] instanceof File)
  if (Object.hasOwn(tools, 'sar-align-options')) {
    const v = tools['sar-align-options'] as Record<string, number>
    check(
      v &&
        ['clk', 'vp', 'vn', 'bit', 'skip'].every((k) => Number.isInteger(v[k])) &&
        Number.isFinite(v.level) &&
        Number.isFinite(v.delay) &&
        typeof v.fall === 'boolean',
    )
  }
  const batch = tools['pvt-data'] as { files: File[]; rows: BatchRow[]; plan?: Plan }
  if (batch) {
    check(Array.isArray(batch.files) && batch.files.every((x) => x instanceof File))
    check(Array.isArray(batch.rows) && batch.rows.length <= batch.files.length)
    if (batch.plan) {
      validateParams(batch.plan.params)
      validateCapture(batch.plan.capture)
    }
    batch.rows.forEach((r, i) => {
      check(
        r &&
          r.index === i &&
          typeof r.name === 'string' &&
          typeof r.process === 'string' &&
          (!r.error || typeof r.error === 'string'),
      )
      if (r.result)
        check(
          batch.plan &&
            ['sndr', 'sfdr', 'enob', 'snr', 'thd', 'fin', 'level', 'fs'].every(
              (k) => typeof r.result![k as keyof typeof r.result] === 'number',
            ),
        )
    })
  }
  const selected = tools['pvt-traces']
  if (selected)
    check(
      Array.isArray(selected) &&
        selected.length <= 6 &&
        selected.every((i) => Number.isInteger(i) && batch?.rows[i]?.result),
    )
  const l = tools['pvt-limits'] as Record<string, number>
  if (l) check([l.sndr, l.sfdr, l.enob].every(Number.isFinite))
  const p = tools['pvt-params'] as Params
  if (p)
    check(
      winTypes.includes(p.win) && Number.isFinite(p.fs) && Number.isInteger(p.n) && Number.isFinite(p.osr),
    )
  const style = tools['paper-style'] as Style
  if (style)
    check(
      [
        style.width,
        style.height,
        style.line,
        style.font,
        style.left,
        style.right,
        style.low,
        style.high,
        style.zoomEnd,
      ].every(Number.isFinite),
    )
  const colors = tools['paper-colors']
  if (colors)
    check(
      Array.isArray(colors) &&
        colors.length <= 6 &&
        colors.every((v) => v === null || /^#[a-f0-9]{6}$/i.test(v)),
    )
  check([undefined, 300, 600].includes(tools['paper-dpi'] as number))
  check([undefined, 2, 10, 16].includes(tools['scope-base'] as number))
}
export async function decodeProject(file: Blob): Promise<Snapshot> {
  const head = await file.slice(0, 12).arrayBuffer()
  const magic = new TextDecoder().decode(head.slice(0, 8))
  check(head.byteLength === 12 && (magic === signature || magic === 'ADCP04\r\n'))
  const size = new DataView(head).getUint32(8, true)
  check(size > 0 && size <= limit && file.size >= 12 + size)
  let offset = 12 + size,
    entries = 0
  const pending: { chunk: Blob; arr: Float64Array; sum?: number }[] = []
  const parts: (File | Float64Array)[] = []
  const demos = new Map<number, Float64Array>()
  const s: Snapshot = JSON.parse(await file.slice(12, offset).text(), (key, v) => {
    check(!['__proto__', 'prototype', 'constructor'].includes(key))
    if (!v?.adcBlock) return v
    if (v.adcBlock === 'nan') return NaN
    if (v.adcBlock === 'demo1') {
      check(magic === signature && Number.isInteger(v.id) && v.id >= 0 && v.id < demoV1.length)
      if (!demos.has(v.id)) demos.set(v.id, demoV1[v.id]().samples)
      return demos.get(v.id)
    }
    if (v.adcBlock === 'ref') {
      check(magic === signature && Number.isSafeInteger(v.index) && v.index >= 0 && v.index < parts.length)
      return parts[v.index]
    }
    check(
      ++entries <= 10000 &&
        Number.isSafeInteger(v.size) &&
        v.size >= 0 &&
        v.offset === offset - 12 - size &&
        offset + v.size <= file.size,
    )
    const chunk = file.slice(offset, offset + v.size)
    offset += v.size
    if (v.adcBlock === 'file') {
      check(typeof v.name === 'string' && v.name.length <= 1024)
      const file = new File([chunk], v.name)
      parts.push(file)
      return file
    }
    check(v.adcBlock === 'f64' && v.size % 8 === 0 && v.size <= maxSamples * 8 && pending.length < 30)
    check(v.sum === undefined || (Number.isInteger(v.sum) && v.sum >= 0 && v.sum <= 0xffffffff))
    const arr = new Float64Array(v.size / 8)
    parts.push(arr)
    pending.push({ chunk, arr, sum: v.sum })
    return arr
  })
  check(
    offset === file.size &&
      s &&
      Array.isArray(s.sources) &&
      s.sources.length <= 11 &&
      typeof s.page === 'string' &&
      s.tools &&
      typeof s.tools === 'object' &&
      !Array.isArray(s.tools) &&
      s.options,
  )
  const o = s.options
  check(
    ['ramp', 'sine', 'dc'].includes(o.mode) &&
      ['best', 'end'].includes(o.fit) &&
      Number.isInteger(o.bits) &&
      o.bits >= 2 &&
      o.bits <= 16,
  )
  check(
    Object.keys(defaultDensity).every(
      (k) => typeof o[k as keyof DensityOptions] === typeof defaultDensity[k as keyof DensityOptions],
    ),
  )
  check(
    [o.span, o.peak, o.inlLimit, o.dnlLimit, o.offsetLimit, o.gainLimit].every(
      (v) => Number.isFinite(v) && v > 0,
    ) && Number.isFinite(o.center),
  )
  if (s.template) {
    check(!s.sources.length && !entries && !demos.size && !s.tools['pvt-data'])
    validateParams(s.template.params)
    validateCapture(s.template.capture)
  } else check(Number.isInteger(s.active) && !!s.sources[s.active])
  if (s.compact !== undefined)
    check(
      s.compact === true &&
        !s.template &&
        s.sources.length === 1 &&
        !s.sources[0].localFile &&
        !s.tools['pvt-data'] &&
        !s.tools['sar-training'] &&
        !s.tools['sar-validation'] &&
        !s.tools['sar-alignment'],
    )
  if (s.template || s.compact || !s.sources.length) check(mapKeys.every((k) => !Object.hasOwn(s.tools, k)))
  validateTools(s.tools)
  for (const src of s.sources) {
    check(
      src &&
        typeof src.name === 'string' &&
        src.name.length > 0 &&
        src.samples instanceof Float64Array &&
        (src.alias === undefined || (typeof src.alias === 'string' && src.alias.length <= 64)) &&
        (src.note === undefined || typeof src.note === 'string') &&
        [src.demo, src.example].every((v) => v === undefined || typeof v === 'boolean'),
    )
    check(src.bits === undefined || (Number.isInteger(src.bits) && src.bits >= 1 && src.bits <= 32))
    check(src.localFile === undefined || src.localFile instanceof File)
    const t = src.times
    if (t !== undefined) check(t instanceof Float64Array && t.length === src.samples.length)
    if (src.capture !== undefined) validateCapture(src.capture)
    validateParams(src.params, src.samples.length)
    if (src.initialParams !== undefined) validateParams(src.initialParams, src.samples.length)
  }
  check(s.sources.filter((src) => !src.demo).length <= recordLimit)
  if (s.range !== undefined)
    check(
      !s.template &&
        Array.isArray(s.range) &&
        s.range.length === 2 &&
        s.range.every(Number.isInteger) &&
        s.range[0] >= 0 &&
        s.range[1] > s.range[0] &&
        s.range[1] <= s.sources[s.active].samples.length,
    )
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
    check(src.samples.every(Number.isFinite))
    const t = src.times
    if (t) check(t.every((v, i) => Number.isFinite(v) && (!i || v > t[i - 1])))
  }
  return s
}

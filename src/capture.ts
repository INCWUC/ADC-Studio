import { type Column, maxSamples } from './data'
import { type Dataset, type Format, formatTitle } from './cadence'
import { pow2floor, type Source, type Params, valid, hz, num, short, clamp } from './dsp'

export type InputMode = 'volt' | 'diff' | 'unsigned' | 'signed' | 'binary' | 'bits' | 'hex'
export type Sampling = 'rows' | 'grid' | 'edge'
export const modeNames: Record<InputMode, string> = {
  volt: '幅值 / 电压',
  diff: '差分电压 P − N',
  unsigned: '无符号码字',
  signed: '有符号整数',
  binary: '单列二进制码',
  bits: '多列数字电平',
  hex: '十六进制码',
}
export const samplingNames: Record<Sampling, string> = {
  rows: '逐行取样',
  grid: '固定采样率',
  edge: '时钟边沿',
}
export type CaptureSettings = {
  mode: InputMode
  index: number
  minus: number
  bits: number
  logic: number
  msb: boolean
  twos: boolean
  normalizedBy: number
  offset: number
  mapping: number[]
  time: number
  scale: number
  fs: number
  sampling: Sampling
  startSec: number | null
  endSec: number | null
  phaseSec: number
  skip: number
  clock: number
  threshold: number
  falling: boolean
  stride: number
  linear: boolean
  n: number
  osr: number
  win: Params['win']
}
export type Channel = {
  id: number
  name: string
  n: number
  kind: Column['kind']
  unit: string
  axis: number
  scale: number
  min: number
  max: number
  fs: number | null
  first: number
  last: number
  bad: number
  duplicates: number
}
export type FileInfo = {
  name: string
  rows: number
  format: Dataset['format']
  notices: string[]
  channels: Channel[]
  initial: CaptureSettings
  buses: { name: string; bits: number[]; complete: boolean }[]
}
export type CaptureRecord = {
  format: Dataset['format']
  requested: Format
  signal: string
  channels: string[]
  settings: CaptureSettings
  clock?: string
  method: string
  start: number
  end: number
  deltaPct: number
  minPeriod: number
  maxPeriod: number
  rawCount: number
  count: number
  warnings: string[]
  axis: string
  maxGap: number
  near: number
  timeColumn?: string
}
export type InspectResult = {
  start: number
  flags: { index: number; title: string }[]
  meta: CaptureRecord
  fs: number
  n: number
  minimum: number
  maximum: number
  dc: number
  clip: number
  points: { t: number; v: number; raw: number }[]
  trace: {
    time: number[]
    value: number[]
    clockTime: number[]
    clockValue: number[]
    level: number
    events: number[]
    left: number
    right: number
    units: string
    label: string
    step: boolean
    clockStep: boolean
    approx: boolean
  }
}
export type Extraction = {
  source: Source
  readonly preview: InspectResult
  previewAt: (start: number) => InspectResult
}
export const timeScales: [number, string][] = [
  [1, 's'],
  [1e-3, 'ms'],
  [1e-6, 'µs'],
  [1e-9, 'ns'],
  [1e-12, 'ps'],
  [1e-15, 'fs'],
]
export function timeLabel(sec: number, digits = 5) {
  if (sec === 0) return '0 s'
  const [factor, unit] = timeScales.find(([k]) => Math.abs(sec) >= k * 0.999999999) ?? timeScales.at(-1)!
  return short(sec / factor, digits) + ' ' + unit
}
export function getChannel(c: Column, id: number): Channel {
  const v = c.v,
    n = v.length,
    scale = c.scale || 1
  let min = Infinity,
    max = -Infinity,
    bad = 0,
    duplicates = 0,
    ordered = true
  for (let i = 0; i < n; i++) {
    const x = v[i]
    if (!Number.isFinite(x)) {
      bad++
      continue
    }
    if (x < min) min = x
    if (x > max) max = x
    if (c.kind === 'time' && i) {
      if (x === v[i - 1]) duplicates++
      if (x < v[i - 1]) ordered = false
    }
  }
  let fs: number | null = null
  if (c.kind === 'time' && !bad && ordered && !duplicates && n > 1) {
    const dt = (max - min) / (n - 1)
    fs = 1 / (dt * scale)
    for (let i = 1; i < n; i++)
      if (Math.abs(v[i] - v[i - 1] - dt) > 0.005 * dt) {
        fs = null
        break
      }
  }
  return {
    id,
    name: c.name,
    n,
    kind: c.kind,
    unit: c.unit || '',
    axis: c.clockOf ?? -1,
    scale,
    min,
    max,
    fs,
    first: v[0] * scale,
    last: v[n - 1] * scale,
    bad,
    duplicates,
  }
}
const clean = (name: string) =>
  name
    .replace(/\s*[\[(](?:[a-zµμ]?V|volt(?:age)?|code|logic|bit)[)\]]\s*$/i, '')
    .replace(/\\(?=[<>[\]])/g, '')
    .trim()
function findBuses(channels: Channel[]) {
  const signals = new Map<string, Map<number, number>>()
  for (const c of channels) {
    const m = clean(c.name).match(/^(.*?)(?:<(\d+)>|\[(\d+)\]|\((\d+)\)|[_\.]?(\d+))$/)
    if (!m || !m[1] || c.kind === 'time') continue
    const id = Number(m[2] ?? m[3] ?? m[4] ?? m[5])
    if (id > 255) continue
    const entries = signals.get(m[1]) ?? new Map<number, number>()
    entries.set(id, entries.has(id) ? -1 : c.id)
    signals.set(m[1], entries)
  }
  const records = Array.from(signals, ([name, m]) => {
    const max = Math.max(...m.keys()),
      min = Math.min(...m.keys()),
      indices = Array.from({ length: max - min + 1 }, (_, i) => m.get(max - i) ?? -1)
    return { name, bits: indices, complete: min === 0 && !indices.includes(-1), n: m.size }
  })
  return records
    .filter((r) => r.n >= 2 && r.bits.length <= 24)
    .sort((a, b) => Number(b.complete) - Number(a.complete) || b.n - a.n)
}
function mid(c: Channel) {
  return Number.isFinite(c?.max) && c.max > c.min ? +(c.min * 0.5 + c.max * 0.5).toPrecision(6) : 0.5
}
function clockScore(name: string) {
  const n = clean(name).toLowerCase().split('/').at(-1) ?? ''
  if (/(?:^|[._])(?:eoc|done|valid|drdy|data_ready|rdy|conv_done)(?:$|[._])/.test(n)) return 4
  if (/^(?:clk|ck|clock|clks|clk_s|sample_clk|clksamp|adc_clk|sclk|clk_out|out_clk|clko|clkout)$/.test(n))
    return 3
  return /(?:^|[_.])(?:clk|clock|eoc|valid|done|strobe)(?:[_\d.]|$)/.test(n) ? 1 : 0
}
export function describe(data: Dataset, current: Params): FileInfo {
  const channels = data.cols.map(getChannel)
  const signals = channels.filter((c) => c.kind !== 'time' && c.n > 0)
  if (!signals.length) throw Error('文件中没有可用的信号列，请检查表头和波形范围。')
  const buses = findBuses(signals)
  const clock = signals
    .filter((c) => c.axis >= 0 && clockScore(c.name) > 0 && c.min < c.max)
    .sort((a, b) => clockScore(b.name) - clockScore(a.name))[0]
  const first = signals.find((c) => c !== clock) ?? signals[0]
  const packed = signals.find(
    (c) =>
      c.kind === 'bus' ||
      !!data.cols[c.id].packedWidth ||
      (/^(?:.*\/)?(?:word|code|dout|data|out|bus|adc_out)(?:[<[]\d+:\d+[>\]])?$/i.test(clean(c.name)) &&
        data.cols[c.id].binary),
  )
  const pair = signals
    .map((c) => {
      const pos = clean(c.name)
      if (!/(?:_?p(?:os)?|\+)$/i.test(pos)) return
      const neg = pos
        .toLowerCase()
        .replace(/(pos|p|\+)$/i, (match) => (match === 'pos' ? 'neg' : match === 'p' ? 'n' : '-'))
      const other = signals.find((d) => clean(d.name).toLowerCase() === neg)
      return other ? { pos: c, neg: other } : undefined
    })
    .find((p) => p && /(?:out|adc|diff|v[pm]|dac)/i.test(p.pos.name))
  const bus = buses.find(
    (b) =>
      b.complete &&
      /(?:^|\/|_)(?:d|b|q|bit|data|dout|out|code|adc|adc_out|adc_dout|db|bitout|outb|do)$/i.test(b.name),
  )
  const main =
    packed ??
    (bus
      ? channels[bus.bits[0]]
      : (pair?.pos ??
        signals.find((c) =>
          /^(?:.*\/)?(?:adc_out|out|code|vout|dout|data|adc|output)$/i.test(clean(c.name)),
        ) ??
        first))
  const col = data.cols[main.id],
    t = channels[main.axis]
  let mode: InputMode = 'volt'
  let bits = 12,
    mapping: number[] = []
  if (packed || col.kind === 'bus') {
    mode = col.kind === 'bus' || col.binary ? 'binary' : 'unsigned'
    bits = col.packedWidth || col.binaryWidth || 12
  } else if (bus) {
    mode = 'bits'
    mapping = bus.bits
    bits = mapping.length
  } else if (pair) mode = 'diff'
  else if (
    /^(?:.*\/)?(?:code|word|dout|adc_code|data|码字)(?:[<[]\d+:\d+[>\]])?$/i.test(clean(col.name)) &&
    main.max > 2 &&
    Number.isInteger(main.max) &&
    Number.isInteger(main.min)
  ) {
    mode = main.min < 0 ? 'signed' : 'unsigned'
    const range = col.name.match(/[<[](\d+):(\d+)[>\]]/)
    bits = range
      ? Math.abs(Number(range[1]) - Number(range[2])) + 1
      : Math.max(
          1,
          Math.ceil(Math.log2(mode === 'signed' ? Math.max(-main.min, main.max + 1) * 2 : main.max + 1)),
        )
  }
  const useEdge =
    clock &&
    clock.id !== main.id &&
    (mode === 'bits' || mode === 'binary' || mode === 'unsigned' || mode === 'signed' || !t?.fs) &&
    main.axis >= 0
  const initial: CaptureSettings = {
    mode,
    index: main.id,
    minus: pair?.neg.id ?? signals.find((c) => c.id !== main.id && c !== clock)?.id ?? -1,
    bits: clamp(bits, 1, 24),
    logic: mid(main),
    msb: true,
    twos: false,
    normalizedBy: 1,
    offset: 0,
    mapping,
    time: main.axis >= 0 ? -2 : -1,
    scale: 0,
    fs: current.fs,
    sampling: useEdge ? 'edge' : 'rows',
    startSec: null,
    endSec: null,
    phaseSec: 0,
    skip: 0,
    clock: clock?.id ?? signals.find((c) => c.id !== main.id && c.axis >= 0)?.id ?? -1,
    threshold: mid(clock ?? main),
    falling: false,
    stride: 1,
    linear: true,
    n: 0,
    osr: 1,
    win: current.win,
  }
  return {
    name: data.name,
    rows: data.rows,
    format: data.format,
    channels,
    buses,
    initial,
    notices: data.notices,
  }
}
export function indexedBits(info: FileInfo, index: number, bits: number) {
  return info.channels
    .filter((c) => c.id >= index && c.kind !== 'time')
    .slice(0, bits)
    .map((c) => c.id)
}
export function useIds(info: FileInfo, s: CaptureSettings) {
  if (s.mode === 'bits') {
    const m = s.mapping.length ? s.mapping : indexedBits(info, s.index, s.bits)
    return s.msb ? m : [...m].reverse()
  }
  if (s.mode === 'diff') return [s.index, s.minus]
  return [s.index]
}
export function axisId(info: FileInfo, s: CaptureSettings, id: number) {
  return s.time === -2 ? (info.channels[id]?.axis ?? -1) : s.time
}
function lower(x: Float64Array, v: number, after = false) {
  let l = 0,
    h = x.length
  while (l < h) {
    const m = l + Math.floor((h - l) / 2)
    if (x[m] < v || (after && x[m] === v)) l = m + 1
    else h = m
  }
  return l
}
type Signal = {
  id: number
  axisId: number
  name: string
  v: Float64Array
  t?: Float64Array
  scale: number
  hold: boolean
  start: number
  end: number
}
export function wave(data: Dataset, info: FileInfo, s: CaptureSettings, id: number, clock = false): Signal {
  const c = data.cols[id],
    axis = axisId(info, s, id)
  if (clock && !c) throw Error('请选择 CLK 或 EOC 作为取样时钟。若文件没有时钟列，请使用固定采样率。')
  if (!c || id === axis) throw Error('请选择有效的信号列，信号与时间列不能相同。')
  const x = data.cols[axis]
  const k = s.scale || x?.scale || 1
  const t = x?.v,
    n = c.v.length
  if (!n) throw Error(c.name + ' 没有采样值。')
  if (t && n !== t.length) throw Error(c.name + ' 与所选时间轴长度不一致，请选择对应的 X 列。')
  if (t) {
    if (t.length < 2) throw Error(c.name + ' 的时间点不足。')
    for (let i = 0; i < t.length; i++) {
      if (!Number.isFinite(t[i])) throw Error(c.name + ' 的时间轴第 ' + (i + 1) + ' 行为空或无效。')
      if (i && t[i] < t[i - 1])
        throw Error(
          c.name + ' 的时间轴在第 ' + (i + 1) + ' 行回跳，可能含有多个仿真工况，请按单条瞬态轨迹导出。',
        )
    }
  }
  const digital = c.kind === 'logic' || c.kind === 'bus'
  let v = c.v
  if (!clock && s.mode === 'binary') {
    if (c.binary) v = c.binary
    else if (c.kind !== 'bus' && !c.packedWidth && !c.v.every((n) => n === 0 || n === 1 || Number.isNaN(n)))
      throw Error('所选列包含非二进制字符。十进制数据请改选无符号或有符号整数。')
  } else if (!clock && s.mode === 'hex') {
    if (c.hex) v = c.hex
    else if (!c.packedWidth && !digital)
      v = c.v.map((x) => (Number.isInteger(x) && x >= 0 ? parseInt(String(x), 16) : NaN))
  }
  const analog = s.mode === 'volt' || s.mode === 'diff' || s.mode === 'bits'
  return {
    id,
    axisId: axis,
    name: c.name,
    v,
    t,
    scale: k,
    hold: digital || (!clock && (!analog || !s.linear)),
    start: t ? t[0] * k : 0,
    end: t ? t[n - 1] * k : (n - 1) / s.fs,
  }
}
function sampleFn(w: Signal, tolerance: number, track?: (gap: number) => void, begin?: number) {
  const t = w.t!
  let j = begin === undefined ? 0 : Math.max(0, lower(t, begin / w.scale) - 1)
  return (time: number) => {
    const x = time / w.scale,
      tol = tolerance / w.scale
    if (time < w.start - tolerance || time > w.end + tolerance)
      throw Error(w.name + ' 的采样时刻超出有效时间范围。')
    while (j + 1 < t.length && t[j + 1] <= x + tol) j++
    if (j === t.length - 1 || Math.abs(x - t[j]) <= tol || w.hold) return w.v[j]
    const d = t[j + 1] - t[j]
    if (track) track(d * w.scale)
    const f = (x - t[j]) / d
    return w.v[j] + f * (w.v[j + 1] - w.v[j])
  }
}
// Count transitions between delay settings even when a pulse returns to
// the same code before the next sample. Never interpolate a packed word.
export function transitionCounts(
  data: Dataset,
  info: FileInfo,
  s: CaptureSettings,
  times: Float64Array,
  start: number,
  step: number,
  n: number,
) {
  const hits = new Uint32Array(n)
  for (const id of useIds(info, s)) {
    const w = wave(data, info, s, id),
      t = w.t!
    let edge = 0
    for (let i = 1; i < t.length; i++) {
      const a = w.v[i - 1],
        b = w.v[i]
      if (a === b) continue
      let cross = t[i]
      if (s.mode === 'bits' && Number.isFinite(a + b)) {
        if (a >= s.logic === b >= s.logic) continue
        if (!w.hold) cross = t[i - 1] + ((t[i] - t[i - 1]) * (s.logic - a)) / (b - a)
      }
      const when = cross * w.scale
      while (edge < times.length && times[edge] - s.phaseSec + start + (n - 1) * step < when - step * 1e-7)
        edge++
      if (edge === times.length) break
      for (let j = edge; j < times.length; j++) {
        const offset = (when - times[j] + s.phaseSec - start) / step
        if (offset < -1e-7) break
        const index = Math.ceil(offset - 1e-7)
        if (index >= 0 && index < n) hits[index]++
      }
    }
  }
  return hits
}
function clockEdges(w: Signal, s: CaptureSettings, from: number, to: number, tol: number) {
  const t = w.t!,
    v = w.v,
    level = s.threshold,
    times: number[] = []
  let count = 0
  for (let j = 1; j < v.length; j++) {
    const a = v[j - 1],
      b = v[j]
    if (!Number.isFinite(a) || !Number.isFinite(b)) {
      if (t[j] * w.scale >= from - tol && t[j - 1] * w.scale <= to + tol && count)
        throw Error(
          '时钟 ' + w.name + ' 在 ' + timeLabel(t[j] * w.scale) + ' 处存在无效电平。请先截取连续的稳定区间。',
        )
      continue
    }
    if (s.falling ? !(a >= level && b < level) : !(a < level && b >= level)) continue
    const edge = (w.hold ? t[j] : t[j - 1] + ((t[j] - t[j - 1]) * (level - a)) / (b - a)) * w.scale
    const sample = edge + s.phaseSec
    if (sample < from - tol || sample > to + tol) continue
    if (count++ % s.stride !== 0) continue
    if (Math.floor((count - 1) / s.stride) < s.skip) continue
    times.push(sample)
    if (times.length > maxSamples) throw Error('边沿过多，请限制时间范围或增大边沿间隔。')
  }
  if (!times.length) throw Error('没有检测到可用的时钟边沿。请检查时钟、方向、阈值与时间范围。')
  return new Float64Array(times)
}

function makePreviewTrace(w: Signal, begin: number, end: number) {
  if (!w.t) return { time: [] as number[], value: [] as number[] }
  const t = w.t
  const lo = Math.max(0, lower(t, begin / w.scale) - 1),
    stop = Math.min(t.length, lower(t, end / w.scale, true) + 1)
  const time: number[] = [],
    value: number[] = []
  const stride = Math.max(1, Math.ceil((stop - lo) / 500))
  const put = (i: number) => {
    time.push(t[i] * w.scale)
    value.push(w.v[i])
  }
  for (let i = lo; i < stop; i += stride) {
    let mn = i,
      mx = i
    for (let j = i + 1; j < Math.min(i + stride, stop); j++) {
      if (w.v[j] < w.v[mn]) mn = j
      if (w.v[j] > w.v[mx]) mx = j
    }
    put(Math.min(mn, mx))
    if (mn !== mx) put(Math.max(mn, mx))
  }
  return { time, value }
}
// Only the small interval shown on screen is reconstructed. Preserve the
// independent transition times of P/N and of all bit lines, including crossings
// between simulator breakpoints. The acquisition itself always uses the full data.
function previewOutput(
  waves: Signal[],
  s: CaptureSettings,
  left: number,
  right: number,
  points: InspectResult['points'],
  tol: number,
) {
  const digital = s.mode !== 'volt' && s.mode !== 'diff'
  const step = digital || waves.every((w) => w.hold)
  if (waves.some((w) => !w.t)) return { time: [], value: [], step, approx: false }
  const intervals = waves.map((w) => {
    const t = w.t!
    const lo = lower(t, left / w.scale),
      hi = lower(t, right / w.scale, true)
    return { lo, hi }
  })
  const count = intervals.reduce((n, p) => n + p.hi - p.lo, 0)
  const approx = count > 2400
  const ticks = [left, ...points.map((p) => p.t), right]
  if (approx) {
    // Preserve extrema of dense analog signals as well as every sample marker.
    for (const w of waves) {
      const envelope = makePreviewTrace(w, left, right)
      for (const t of envelope.time) if (left < t && t < right) ticks.push(t)
      if (ticks.length > 3200) break
    }
    for (let j = 1; j < 640; j++) ticks.push(left + ((right - left) * j) / 640)
  } else {
    waves.forEach((w, k) => {
      const t = w.t!,
        { lo, hi } = intervals[k]
      for (let j = lo; j < hi; j++) ticks.push(t[j] * w.scale)
      if (s.mode !== 'bits' || w.hold) return
      for (let j = Math.max(lo, 1); j <= Math.min(hi, t.length - 1); j++) {
        const a = w.v[j - 1],
          b = w.v[j]
        if (!Number.isFinite(a + b) || a >= s.logic === b >= s.logic) continue
        const cross = (t[j - 1] + ((t[j] - t[j - 1]) * (s.logic - a)) / (b - a)) * w.scale
        const after = cross + Math.max(tol * 2, (t[j] - t[j - 1]) * w.scale * 1e-8)
        if (after > left && after < right) ticks.push(after)
      }
    })
  }
  ticks.sort((a, b) => a - b)
  const read = waves.map((w) => sampleFn(w, tol, undefined, left))
  const time: number[] = [],
    value: number[] = []
  const half = 2 ** (s.bits - 1)
  for (const t of ticks) {
    if (time.length && time[time.length - 1] === t) continue
    let v = 0
    for (let i = 0; i < read.length; i++) {
      const y = read[i](t)
      if (!Number.isFinite(y)) {
        v = NaN
        break
      }
      v = s.mode === 'bits' ? 2 * v + Number(y >= s.logic) : i === 0 ? y : v - y
    }
    if (digital && s.twos && s.mode !== 'signed' && v >= half) v -= 2 * half
    if (step && value.length && value[value.length - 1] === v && t !== right) continue
    time.push(t)
    value.push(v)
  }
  return { time, value, step, approx }
}
function tooShort(count: number) {
  if (count < 64)
    throw Error(
      '当前得到 ' + num(Math.max(0, count)) + ' 个样本，FFT 至少需要 64 点。请检查采样率、时钟及截取范围。',
    )
  if (count > maxSamples || !Number.isFinite(count))
    throw Error('取样超过 2,097,152 点，请缩小时间范围或降低目标采样率。')
}
export function extract(
  data: Dataset,
  info: FileInfo,
  s: CaptureSettings,
  current: Params,
  requested: Format = 'auto',
): Extraction {
  const digital = s.mode !== 'volt' && s.mode !== 'diff'
  if (!Number.isInteger(s.bits) || s.bits < 1 || s.bits > 24) throw Error('位宽需要在 1 到 24 bit 之间。')
  if (!digital && !(s.normalizedBy > 0)) throw Error('满量程峰值必须大于 0。')
  if (!(s.fs >= 1e-3 && s.fs <= 1e14)) throw Error('采样频率超出范围。')
  if (!Number.isInteger(s.skip) || s.skip < 0 || !Number.isInteger(s.stride) || s.stride < 1)
    throw Error('跳过点数需为非负整数，边沿间隔需为正整数。')
  const ids = useIds(info, s)
  if (s.mode === 'bits' && (ids.length !== s.bits || ids.some((n) => n < 0)))
    throw Error('没有足够的位信号，请检查位宽和每一位的信号映射。')
  if (new Set(ids).size !== ids.length) throw Error('信号重复。请检查差分正负端或每一位的映射。')
  const waves = ids.map((id) => wave(data, info, s, id)),
    main = waves[0]
  if (s.sampling === 'edge' && ids.includes(s.clock))
    throw Error('时钟不应包含在所选信号中，请重新选择时钟或位列。')
  const clock = s.sampling === 'edge' ? wave(data, info, s, s.clock, true) : undefined
  if (s.sampling !== 'rows' && (!main.t || waves.some((w) => !w.t) || (clock && !clock.t)))
    throw Error('重采样需要每条波形的时间轴，请选择时间列。')
  const first = Math.max(...waves.map((w) => w.start)),
    last = Math.min(...waves.map((w) => w.end))
  let from = s.startSec ?? first,
    to = s.endSec ?? last
  const tol = Math.max(
    1e-25,
    Math.max(Math.abs(first), Math.abs(last), Math.abs(from), Math.abs(to)) * Number.EPSILON * 24,
  )
  if (!(last > first)) throw Error('所选信号没有共同的有效时间范围。')
  if (from < first - tol || to > last + tol)
    throw Error(
      '时间范围超过信号交集（' + timeLabel(first) + ' 至 ' + timeLabel(last) + '）。请调整起止时间。',
    )
  if (!(to > from)) throw Error('结束时间必须大于起始时间。')
  const warnings = data.notices.slice()
  if (
    s.sampling === 'rows' &&
    main.t &&
    info.channels.some((c) => !ids.includes(c.id) && c.axis >= 0 && clockScore(c.name) > 0 && c.max > c.min)
  )
    warnings.push('文件中有时钟或转换完成信号。逐行取样要求每行正好对应一次转换，否则请改用时钟边沿取样。')
  if (!main.t && data.cols.some((c) => c.kind === 'time'))
    warnings.push('已忽略文件中的时间列，逐行使用手动采样率。')
  if (waves.some((w) => w.start !== first || w.end !== last))
    warnings.push('仅使用所选信号共同覆盖的时间段。')
  let row0 = 0,
    times: Float64Array,
    fs = s.fs,
    method = ''
  if (s.sampling === 'rows') {
    if (waves.some((w) => !!w.t !== !!main.t)) throw Error('部分信号缺少时间轴，请统一时间列。')
    const x = main.t
    row0 = (x ? lower(x, (from - tol) / main.scale) : Math.max(0, Math.ceil((from - tol) * s.fs))) + s.skip
    const stop = x
      ? lower(x, (to + tol) / main.scale, true)
      : Math.min(main.v.length, Math.floor((to + tol) * s.fs) + 1)
    const count = stop - row0
    tooShort(count)
    times = Float64Array.from({ length: count }, (_, j) => (x ? x[j + row0] * main.scale : (row0 + j) / s.fs))
    for (const w of waves.slice(1)) {
      if (w.v.length < stop) throw Error('列长度不一致。请用固定采样率或时钟边沿对齐波形。')
      if (w.t && w.t !== x)
        for (let i = 0; i < count; i++) {
          if (Math.abs(w.t[i + row0] * w.scale - times[i]) > tol)
            throw Error('所选信号的 X 列时间点不同。请改用固定采样率或时钟边沿对齐。')
        }
    }
    method = x ? '按时间列逐行取样' : '按文件顺序逐行取样'
  } else if (s.sampling === 'grid') {
    const start = from + s.phaseSec + s.skip / s.fs
    if (start < first - tol || s.phaseSec < 0) throw Error('固定取样的延时请填写非负值。')
    const count = Math.floor((to - start + tol) * fs) + 1
    tooShort(count)
    times = Float64Array.from({ length: count }, (_, j) => start + j / fs)
    method = '固定 ' + hz(fs, 6) + ' · 延时 ' + timeLabel(s.phaseSec)
  } else {
    times = clockEdges(clock!, s, from, to, tol)
    tooShort(times.length)
    method =
      clock!.name +
      ' ' +
      (s.falling ? '下降沿' : '上升沿') +
      ' · ' +
      short(s.threshold, 6) +
      ' V · 延时 ' +
      timeLabel(s.phaseSec)
    if (s.stride !== 1) method += ' · 每 ' + s.stride + ' 个边沿'
  }
  const count = times.length,
    t0 = times[0],
    t1 = times[count - 1]
  if ((s.sampling === 'rows' && main.t) || clock) fs = (count - 1) / (t1 - t0)
  if (!Number.isFinite(fs) || fs < 1e-3 || fs > 1e14)
    throw Error('无法推算采样率，请核对时间单位与数据顺序。')
  let minPeriod = Infinity,
    maxPeriod = 0,
    worstEdge = 1
  for (let j = 1; j < count; j++) {
    const dt = times[j] - times[j - 1]
    if (!(dt > 0)) throw Error('存在重复或倒序的采样时刻。请改用固定采样率，或检查时钟阈值。')
    minPeriod = Math.min(minPeriod, dt)
    maxPeriod = Math.max(maxPeriod, dt)
    if (Math.abs(dt * fs - 1) > Math.abs((times[worstEdge] - times[worstEdge - 1]) * fs - 1)) worstEdge = j
  }
  const deltaPct = 100 * Math.max(Math.abs(maxPeriod * fs - 1), Math.abs(1 - minPeriod * fs))
  if (s.sampling === 'rows' && deltaPct > 0.5000001)
    throw Error('检测到非等间隔时间点。请切换为「固定采样率」并填写 ADC 采样率，或按「时钟边沿」取样。')
  if (clock) {
    if (deltaPct > 20)
      throw Error(
        '时钟周期的最大偏差达到 ' +
          short(deltaPct, 2) +
          '%，可能有漏沿或多沿。第 ' +
          worstEdge +
          ' 至 ' +
          (worstEdge + 1) +
          ' 个采样点（' +
          timeLabel(times[worstEdge - 1]) +
          ' 至 ' +
          timeLabel(times[worstEdge]) +
          '）间隔为 ' +
          timeLabel(times[worstEdge] - times[worstEdge - 1]) +
          '。请检查时钟、阈值及起止时间。',
      )
    if (deltaPct > 0.5)
      warnings.push('时钟周期间隔有波动，按平均采样率标定频率轴。请确认这是预期的时钟抖动。')
    if (Math.abs(s.phaseSec) >= minPeriod / s.stride)
      warnings.push('延时超过一个原始边沿周期，样本可能来自另一转换周期。')
  }
  const half = 2 ** (s.bits - 1)
  const samples = new Float64Array(count)
  let maximum = -Infinity,
    minimum = Infinity,
    dc = 0,
    clip = 0,
    maxGap = 0,
    near = 0
  let firstClip = -1,
    firstNear = -1,
    maxGapAt = -1,
    reading = 0
  const track = (d: number) => {
    if (d > maxGap) {
      maxGap = d
      maxGapAt = reading
    }
  }
  const getters = waves.map((w) =>
    s.sampling === 'rows' ? (_time: number, j: number) => w.v[row0 + j] : sampleFn(w, tol, track, t0),
  )
  let firstRaw = 0
  for (let j = 0; j < count; j++) {
    reading = j
    const t = times[j]
    let raw = 0
    for (let k = 0; k < waves.length; k++) {
      const v = getters[k](t, j)
      if (!Number.isFinite(v))
        throw Error(
          waves[k].name +
            ' 在第 ' +
            (j + 1) +
            ' 个取样点（' +
            timeLabel(t) +
            '）含 X/Z、空值或非数值。请调整采样相位、截取时间或跳过启动区间。',
        )
      if (s.mode === 'bits') {
        raw = raw * 2 + Number(v >= s.logic)
        const c = info.channels[waves[k].id]
        if (c.max > c.min && Math.abs(v - s.logic) < 0.05 * (c.max - c.min)) {
          if (!near) firstNear = j
          near++
        }
      } else raw += k === 0 ? v : -v
    }
    if (digital) {
      const signed = s.mode === 'signed'
      if (!Number.isInteger(raw) || raw < (signed ? -half : 0) || raw >= (signed ? half : 2 * half))
        throw Error(
          '第 ' +
            (j + 1) +
            ' 个码字为 ' +
            short(raw, 6) +
            '，超出 ' +
            s.bits +
            ' 位整数范围。请核对格式、位宽与编码。',
        )
      if (s.twos && !signed && raw >= half) raw -= half * 2
      samples[j] = raw / half - (signed || s.twos ? 0 : 1)
    } else samples[j] = (raw - s.offset) / s.normalizedBy
    const v = samples[j]
    if (!Number.isFinite(v) || Math.abs(v) > 1e10) throw Error('幅度超出范围，请核对满量程与信号单位。')
    if (!j) firstRaw = raw
    minimum = Math.min(minimum, v)
    maximum = Math.max(maximum, v)
    dc += v
    if (Math.abs(v) > 1.00000001) {
      if (!clip) firstClip = j
      clip++
    }
  }
  dc /= count
  if (near) warnings.push(num(near) + ' 个位电平靠近判决阈值，请避开切换沿。')
  if (maxGap * fs > 1.05)
    warnings.push('个别插值区间超过采样周期，原始波形可能较稀疏。高精度测量优先使用 Spectre strobe 输出。')
  if (Math.abs(maximum - minimum) < 1e-14)
    warnings.push('采样结果为常量（' + short(firstRaw, 6) + '），请核对信号、位宽和采样时刻。')
  if (clip) warnings.push(num(clip) + ' 点超出满量程，请核对峰值与直流中点。')
  if (s.sampling !== 'rows')
    method +=
      ' · ' +
      (waves.every((w) => w.hold)
        ? '前值保持'
        : waves.every((w) => !w.hold)
          ? '线性插值'
          : '模拟量插值，逻辑量前值保持')
  const names = waves.map((w) => w.name)
  const signal =
    s.mode === 'diff' ? names.join(' − ') : s.mode === 'bits' ? names[0] + ' … ' + names.at(-1) : main.name
  const axis = main.t
    ? s.time === -2 && waves.some((x) => x.axisId !== main.axisId)
      ? '各信号独立 X 列'
      : data.cols[main.axisId].name
    : '手动采样率'
  const meta: CaptureRecord = {
    format: data.format,
    requested,
    settings: s,
    signal,
    channels: names,
    clock: clock?.name,
    axis,
    method,
    start: t0,
    end: t1,
    deltaPct,
    minPeriod,
    maxPeriod,
    rawCount: main.v.length,
    count,
    warnings,
    maxGap,
    near,
    timeColumn: s.time >= 0 ? data.cols[s.time].name : undefined,
  }
  const source: Source = {
    name: data.name,
    samples,
    times,
    bits: digital ? s.bits : undefined,
    capture: meta,
    note: formatTitle(data.format) + ' · ' + signal + ' · ' + method,
    params: {
      n: s.n === -1 ? count : s.n || Math.min(pow2floor(count), 2 ** 20),
      fs,
      osr: s.osr,
      start: 0,
      win: s.win,
      nh: current.nh,
    },
  }
  if (s.osr > 1) source.params.search = 'band'
  const error = valid(source, source.params)
  if (error) throw Error(error)
  // The parser keeps the channels in the worker. Scrubbing reconstructs only
  // the displayed interval and never changes sampling or the FFT start.
  const flags: InspectResult['flags'] = []
  if (clip) flags.push({ index: firstClip, title: '首次超量程' })
  if (near) flags.push({ index: firstNear, title: '首次靠近阈值' })
  if (clock && deltaPct > 0.5) flags.push({ index: worstEdge, title: '最大周期偏差' })
  if (maxGap * fs > 1.05) flags.push({ index: maxGapAt, title: '最大插值间隔' })
  const previewAt = (position: number): InspectResult => {
    const start = clamp(Math.floor(position) || 0, 0, count - 13)
    const left = Math.max(first, times[start] - 0.6 / fs),
      right = Math.min(last, times[start + 12] + 0.65 / fs)
    const analog = digital
      ? []
      : waves.map((w) =>
          s.sampling === 'rows'
            ? (_: number, j: number) => w.v[row0 + j]
            : sampleFn(w, tol, undefined, times[start]),
        )
    const points = Array.from({ length: 13 }, (_, i) => {
      const j = start + i,
        t = times[j],
        v = samples[j]
      const raw = digital
        ? (v + (s.twos || s.mode === 'signed' ? 0 : 1)) * half
        : analog[0](t, j) - (analog[1]?.(t, j) ?? 0)
      return { t, v, raw }
    })
    const rawTrace = previewOutput(waves, s, left, right, points, tol)
    const clockTrace = clock ? makePreviewTrace(clock, left, right) : { time: [], value: [] }
    const events: number[] = []
    if (clock) {
      for (let j = lower(times, left + s.phaseSec); j < times.length && times[j] <= right + s.phaseSec; j++)
        events.push(times[j] - s.phaseSec)
    }
    const trace = {
      ...rawTrace,
      left,
      right,
      clockStep: clock?.hold ?? false,
      clockTime: clockTrace.time,
      clockValue: clockTrace.value,
      events,
      level: s.threshold,
      units: digital ? 'code' : 'V',
      label: main.name,
    }
    return { start, flags, meta, fs, n: source.params.n, minimum, maximum, dc, clip, points, trace }
  }
  return {
    source,
    previewAt,
    get preview() {
      return previewAt(0)
    },
  }
}

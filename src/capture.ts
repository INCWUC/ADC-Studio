import {
  acquire,
  timeline,
  previewWave,
  previewEnvelope,
  channelStats,
  checkTimes,
  countTransitions,
} from '../_build/adc-kernel.mjs'
import { type Column } from './data'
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
  const { min, max, bad, duplicates, fs: rate } = channelStats(v, c.kind === 'time', scale)
  const fs = rate || null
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
    const issue = checkTimes(t, c.name)
    if (issue) throw Error(issue)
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
    const w = wave(data, info, s, id)
    if (!w.t) throw Error('重采样需要每条波形的时间轴，请选择时间列。')
    countTransitions(asTrace(w, info), s, times, start, step, hits)
  }
  return hits
}
const noTime = new Float64Array()
function asTrace(w: Signal, info: FileInfo) {
  const c = info.channels[w.id]
  return { ...w, t: w.t ?? noTime, low: c.min, high: c.max }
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
  const traces = waves.map((w) => asTrace(w, info))
  const timing = timeline(
    traces,
    clock ? asTrace(clock, info) : traces[0],
    s,
    from,
    to,
    tol,
    timeLabel,
    num,
    short,
  )
  const { times, fs, minPeriod, maxPeriod, worstEdge, deltaPct } = timing
  const count = times.length,
    t0 = times[0],
    t1 = times[count - 1]
  let method = ''
  if (s.sampling === 'rows') method = main.t ? '按时间列逐行取样' : '按文件顺序逐行取样'
  else if (s.sampling === 'grid') method = '固定 ' + hz(fs, 6) + ' · 延时 ' + timeLabel(s.phaseSec)
  else {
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
  const { samples, minimum, maximum, dc, clip, maxGap, near, firstClip, firstNear, maxGapAt, firstRaw } =
    acquire(traces, s, timing, tol, timeLabel, num, short)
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
    const { points, events, ...rawTrace } = previewWave(
      traces,
      s,
      !!clock,
      timing,
      samples,
      start,
      left,
      right,
      tol,
    )
    const clockTrace = clock ? previewEnvelope(asTrace(clock, info), left, right) : { time: [], value: [] }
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

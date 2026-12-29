import {
  captureData,
  checkSelection,
  previewRange,
  previewWave,
  timeLabel as showTime,
  previewEnvelope,
  channelStats,
  recommendChannels,
  indexedBits as signalBits,
  channelIds,
  checkTimes,
  countTransitions,
} from '../_build/adc-kernel.mjs'
import { type Column } from './data'
import { type Dataset, type Format, formatTitle } from './cadence'
import { type Source, type Params, valid } from './dsp'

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
export const timeLabel = (sec: number, digits = 5) => showTime(sec, digits)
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
export function describe(data: Dataset, current: Params): FileInfo {
  const channels = data.cols.map(getChannel)
  const proposal = recommendChannels(
    channels.map(({ id, name, kind, n, axis, min, max, fs }) => {
      const c = data.cols[id]
      return {
        name,
        kind: kind ?? 'real',
        n,
        axis,
        min,
        max,
        fs: fs ?? 0,
        binary: !!c.binary,
        binary_width: c.binaryWidth ?? 0,
        packed: c.packedWidth ?? 0,
      }
    }),
  )
  if (!proposal) throw Error('文件中没有可用的信号列，请检查表头和波形范围。')
  const { buses, logic, threshold, ...selection } = proposal
  const initial: CaptureSettings = {
    ...selection,
    logic: +logic.toPrecision(6),
    threshold: +threshold.toPrecision(6),
    msb: true,
    twos: false,
    normalizedBy: 1,
    offset: 0,
    scale: 0,
    fs: current.fs,
    startSec: null,
    endSec: null,
    phaseSec: 0,
    skip: 0,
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
  return signalBits(
    info.channels.map((c) => c.kind === 'time'),
    index,
    bits,
  )
}
export function useIds(info: FileInfo, s: CaptureSettings) {
  const ids = s.mode === 'bits' && !s.mapping.length ? indexedBits(info, s.index, s.bits) : s.mapping
  return channelIds(s.mode, s.index, s.minus, s.msb, ids)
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
  if (!Number.isInteger(s.bits)) throw Error('位宽需要在 1 到 24 bit 之间。')
  if (!Number.isInteger(s.skip) || !Number.isInteger(s.stride))
    throw Error('跳过点数需为非负整数，边沿间隔需为正整数。')
  const ids = useIds(info, s)
  const issue = checkSelection(s, ids, s.clock)
  if (issue) throw Error(issue)
  const traces = ids.map((id) => asTrace(wave(data, info, s, id), info))
  const main = traces[0]
  const clock = s.sampling === 'edge' ? asTrace(wave(data, info, s, s.clock, true), info) : undefined
  const {
    data: result,
    axis,
    signal,
    channels: names,
    description: method,
    warnings,
    n,
  } = captureData(traces, clock ?? main, s, {
    ids,
    channels: info.channels,
    notices: data.notices,
    time: s.time,
    n: s.n,
    first: s.startSec ?? 0,
    last: s.endSec ?? 0,
    has_first: s.startSec != null,
    has_last: s.endSec != null,
  })
  const {
    timing,
    values,
    flags,
    coverage: { tolerance: tol },
  } = result
  const { times, fs, minPeriod, maxPeriod, deltaPct } = timing
  const { samples, minimum, maximum, dc, clip, maxGap, near } = values
  const count = times.length
  const meta: CaptureRecord = {
    format: data.format,
    requested,
    settings: s,
    signal,
    channels: names,
    clock: clock?.name,
    axis,
    method,
    start: times[0],
    end: times[count - 1],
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
      n,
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
  const previewAt = (position: number): InspectResult => {
    const { start, left, right } = previewRange(result, position)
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
    const clockTrace = clock ? previewEnvelope(clock, left, right) : { time: [], value: [] }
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

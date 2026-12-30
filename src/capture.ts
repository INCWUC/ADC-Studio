import type { Column } from './data'
import {
  extractWave,
  transitionCounts as countSelected,
  timeLabel as showTime,
  channelInfo,
  describeChannels,
  indexedBits as signalBits,
  signalIds,
  timeAxis,
  signalWave,
} from '../_build/adc-kernel.mjs'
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
export const getChannel = channelInfo
export function describe(data: Dataset, current: Params): FileInfo {
  const result = describeChannels(data.cols, current.fs, current.win)
  if (!result) throw Error('文件中没有可用的信号列，请检查表头和波形范围。')
  return { name: data.name, rows: data.rows, format: data.format, ...result, notices: data.notices }
}
export function indexedBits(info: FileInfo, index: number, bits: number) {
  return signalBits(
    info.channels.map((c) => c.kind === 'time'),
    index,
    bits,
  )
}
export function useIds(info: FileInfo, s: CaptureSettings) {
  return signalIds(info.channels, s)
}
export function axisId(info: FileInfo, s: CaptureSettings, id: number) {
  return timeAxis(info.channels, s.time, id)
}
export type SelectedSignal = {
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
export function wave(
  data: Dataset,
  info: FileInfo,
  s: CaptureSettings,
  id: number,
  clock = false,
): SelectedSignal {
  return signalWave(data.cols, info.channels, s, id, clock)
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
  countSelected(data, info.channels, s, times, start, step, hits)
  return hits
}

export function extract(
  data: Dataset,
  info: FileInfo,
  s: CaptureSettings,
  current: Params,
  requested: Format = 'auto',
): Extraction {
  const { source, previewAt } = extractWave(
    data,
    info.channels,
    s,
    current.nh,
    requested,
    formatTitle(data.format),
  )
  const error = valid(source, source.params)
  if (error) throw Error(error)
  return {
    source,
    previewAt,
    get preview() {
      return previewAt(0)
    },
  }
}

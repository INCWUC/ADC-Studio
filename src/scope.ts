import * as engine from '../_build/adc-kernel.mjs'
import { wave, useIds, type CaptureSettings, type FileInfo } from './capture'
import type { Dataset } from './cadence'
import type { Source } from './dsp'

export type Lane = {
  name: string
  unit: string
  t?: Float64Array
  v: Float64Array
  scale: number
  hold: boolean
  id: number
  bus: boolean
  digital?: boolean
  threshold?: number
}
export function scopeChannels(data: Dataset, info: FileInfo, s: CaptureSettings) {
  const channels = engine.lanePlan(
    info.channels,
    useIds(info, s),
    s.mode,
    s.time,
    s.clock,
    s.sampling === 'edge',
  )
  const lanes: Lane[] = []
  for (const { id, name, unit, bus, digital, main, required } of channels) {
    try {
      const w = wave(data, info, s, id, !main)
      if (!w.t && s.sampling !== 'rows') continue
      lanes.push({
        name,
        id,
        t: w.t,
        v: w.v,
        scale: w.t ? w.scale : 1 / s.fs,
        unit,
        hold: w.hold || bus,
        bus,
        digital,
        threshold: main && s.mode === 'bits' ? s.logic : undefined,
      })
    } catch {
      if (required) throw Error('无法对齐通道 ' + name + '，请检查时间轴。')
    }
  }
  return lanes
}
export function outputLane(s: Source, fs: number): Lane {
  return {
    name: s.bits ? 'DOUT · 取样' : 'ADC · 取样',
    id: -1,
    scale: s.times ? 1 : 1 / fs,
    t: s.times,
    v: engine.outputValues(s.samples, s.bits ?? 0),
    bus: !!s.bits,
    hold: !!s.bits,
    unit: s.bits ? 'code' : 'FS',
  }
}
export const timeAt = (l: Lane, i: number) => (l.t ? l.t[i] : i) * l.scale
const uniform = new Float64Array()
export const scopeLane = (l: Lane): Required<Lane> => ({
  ...l,
  t: l.t ?? uniform,
  digital: !!l.digital,
  threshold: l.threshold ?? NaN,
})
export const lowerIndex = (l: Lane, t: number, after = false) => engine.scopeLower(scopeLane(l), t, after)
export const laneValue = (l: Lane, t: number) => engine.laneValue(scopeLane(l), t)
export const observedMargins = (lanes: Lane[], t: number) => engine.observedMargins(lanes.map(scopeLane), t)
export const envelope = (l: Lane, t0: number, t1: number, w: number) =>
  engine.displayIndices(scopeLane(l), t0, t1, w)
export function startingWindow(s: Source, fs: number, start: number) {
  const range = engine.scopeWindow(
    scopeLane(outputLane({ ...s, bits: undefined }, fs)),
    start,
    fs,
    s.capture?.settings.sampling === 'edge',
  )
  if (!range) throw Error('无法确定有效时间范围。')
  return [range.a, range.b] as [number, number]
}

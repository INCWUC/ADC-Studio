import * as engine from '../_build/adc-kernel.mjs'
import type { CaptureSettings, FileInfo } from './capture'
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
  return engine.scopeChannels(data, info.channels, s).map((lane) => ({
    ...lane,
    threshold: Number.isFinite(lane.threshold) ? lane.threshold : undefined,
  }))
}
export const outputLane = engine.outputLane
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

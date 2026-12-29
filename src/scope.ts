import * as engine from '../_build/adc-kernel.mjs'
import { wave, useIds, type CaptureSettings, type FileInfo } from './capture'
import type { Dataset } from './cadence'
import { type Source, sampleTime, offsetCode } from './dsp'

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
  const used = useIds(info, s)
  const lanes: Lane[] = []
  for (const c of info.channels) {
    if (c.kind === 'time' || s.time === c.id || c.n < 2) continue
    const main = used.includes(c.id)
    const digital = main && !['volt', 'diff'].includes(s.mode)
    const clock = s.sampling === 'edge' && s.clock === c.id
    try {
      const w = wave(data, info, s, c.id, !main)
      if (!w.t && s.sampling !== 'rows') continue
      const bus = c.kind === 'bus' || (digital && s.mode !== 'bits')
      lanes.push({
        name: c.name,
        id: c.id,
        t: w.t,
        v: w.v,
        scale: w.t ? w.scale : 1 / s.fs,
        unit: bus ? 'code' : c.unit || (c.kind === 'logic' ? 'logic' : 'V'),
        hold: w.hold || bus,
        bus,
        digital,
        threshold: main && s.mode === 'bits' ? s.logic : undefined,
      })
    } catch {
      if (main || clock) throw Error('无法对齐通道 ' + c.name + '，请检查时间轴。')
    }
  }
  return lanes.sort(
    (a, b) => Number(b.id === s.clock) - Number(a.id === s.clock) || Number(b.digital) - Number(a.digital),
  )
}
export function outputLane(s: Source, fs: number): Lane {
  return {
    name: s.bits ? 'DOUT · 取样' : 'ADC · 取样',
    id: -1,
    scale: s.times ? 1 : 1 / fs,
    t: s.times,
    v: s.bits ? s.samples.map((v) => offsetCode(v, s.bits!)) : s.samples,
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
  const time = (i: number) => sampleTime(s, i, fs)
  const dt = 1 / fs,
    pad = s.capture?.settings.sampling === 'edge' ? dt * 0.55 : 0
  return [time(start) - pad, time(Math.min(s.samples.length - 1, start + (pad ? 7 : 127))) + pad] as [
    number,
    number,
  ]
}

import { wave, useIds, type CaptureSettings, type FileInfo } from './capture'
import type { Dataset } from './cadence'
import { clamp, type Source, sampleTime, offsetCode } from './dsp'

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
export function lowerIndex(l: Lane, t: number, after = false) {
  let lo = 0,
    hi = l.v.length
  while (lo < hi) {
    const m = (lo + hi) >>> 1,
      v = timeAt(l, m)
    if (v < t || (after && v === t)) lo = m + 1
    else hi = m
  }
  return lo
}
export function laneValue(l: Lane, t: number) {
  const i = lowerIndex(l, t, true) - 1
  if (i < 0 || t > timeAt(l, l.v.length - 1)) return NaN
  if (l.hold || i === l.v.length - 1 || timeAt(l, i) === t) return l.v[i]
  return l.v[i] + ((l.v[i + 1] - l.v[i]) * (t - timeAt(l, i))) / (timeAt(l, i + 1) - timeAt(l, i))
}
export function observedMargins(lanes: Lane[], t: number) {
  let prev = -Infinity,
    next = Infinity
  for (const l of lanes) {
    if (!l.digital || t < timeAt(l, 0) || t > timeAt(l, l.v.length - 1)) continue
    const pos = lowerIndex(l, t, true)
    const change = (i: number) => {
      const a = l.v[i - 1],
        b = l.v[i]
      if (!Number.isFinite(a + b) || a === b) return NaN
      const h = l.threshold
      if (h === undefined) return timeAt(l, i)
      if (a >= h === b >= h) return NaN
      return l.hold
        ? timeAt(l, i)
        : timeAt(l, i - 1) + ((timeAt(l, i) - timeAt(l, i - 1)) * (h - a)) / (b - a)
    }
    for (let i = Math.min(pos, l.v.length - 1); i >= 1 && timeAt(l, i) > prev; i--) {
      const x = change(i)
      if (x <= t) {
        prev = x
        break
      }
    }
    for (let i = Math.max(1, pos); i < l.v.length && timeAt(l, i - 1) < next; i++) {
      const x = change(i)
      if (x > t) {
        next = x
        break
      }
    }
  }
  return [t - prev, next - t]
}
// Keep chronological extrema within each display column, including narrow pulses.
export function envelope(l: Lane, t0: number, t1: number, w: number) {
  const start = clamp(lowerIndex(l, t0) - 1, 0, l.v.length - 1),
    end = Math.min(l.v.length, lowerIndex(l, t1, true) + 1)
  const indices: number[] = []
  if (end - start < w * 4) {
    for (let i = start; i < end; i++) indices.push(i)
  } else {
    for (let a = start; a < end; ) {
      const edge = t0 + ((Math.floor(((timeAt(l, a) - t0) * w) / (t1 - t0)) + 1) * (t1 - t0)) / w
      let min = a,
        max = a,
        b = a + 1,
        gap = -1
      for (; b < end && timeAt(l, b) < edge; b++) {
        if (!Number.isFinite(l.v[b])) gap = b
        else {
          if (l.v[b] < l.v[min] || !Number.isFinite(l.v[min])) min = b
          if (l.v[b] > l.v[max] || !Number.isFinite(l.v[max])) max = b
        }
      }
      const bucket = [...new Set([a, min, max, b - 1, gap])].filter((i) => i >= 0).sort((i, j) => i - j)
      indices.push(...bucket)
      a = b
    }
  }
  return indices
}
export function startingWindow(s: Source, fs: number, start: number) {
  const time = (i: number) => sampleTime(s, i, fs)
  const dt = 1 / fs,
    pad = s.capture?.settings.sampling === 'edge' ? dt * 0.55 : 0
  return [time(start) - pad, time(Math.min(s.samples.length - 1, start + (pad ? 7 : 127))) + pad] as [
    number,
    number,
  ]
}

import * as kernel from '../_build/adc-kernel.mjs'
import { defaults, type Analysis, type Source } from './dsp'
export type TonePlan = {
  count: number
  auto: boolean
  frequencies: number[]
  band: 'nyquist' | 'fft' | 'custom'
  low: number
  high: number
  radius: number
}
export const toneDefault: TonePlan = {
  count: 2,
  auto: true,
  frequencies: [],
  band: 'nyquist',
  low: 0,
  high: 0,
  radius: -1,
}
export function checkTones(p: TonePlan) {
  if (
    !p ||
    !Number.isInteger(p.count) ||
    p.count < 1 ||
    p.count > 8 ||
    typeof p.auto !== 'boolean' ||
    !Array.isArray(p.frequencies) ||
    p.frequencies.length > 8 ||
    ![p.low, p.high, ...p.frequencies].every((x) => Number.isFinite(x) && x >= 0 && x <= 5e13) ||
    !['nyquist', 'fft', 'custom'].includes(p.band) ||
    !Number.isInteger(p.radius) ||
    p.radius < -1 ||
    p.radius > 64
  )
    throw Error('请检查载波、积分区间和谱线半宽。')
}
export function twoTone(): Source {
  const n = 8192,
    fs = 8192e3,
    samples = kernel.twoToneSamples()
  return {
    name: 'TwoTone_IM3_-78dBc.csv',
    samples,
    params: { ...defaults, n, fs },
    example: true,
    note: '双音算法示例 · F1 / F2 各 −8 dBFS · 近端 IM3 各 −78 dBc · IM2 各 −87 dBc',
  }
}
export function toneBounds(a: Analysis, p: TonePlan) {
  return kernel.toneBounds(a.df, a.dcBins, a.last, a.half, a.radius, p)
}
export type Product = {
  label: string
  kind: 'F' | 'H' | 'IM2' | 'IM3' | 'IM3±' | '三音'
  frequency: number
  bin: number
  power: number
  status: string
  margin?: number
}
export function measureTones(a: Analysis, p: TonePlan) {
  checkTones(p)
  const result = kernel.measureTones(a.power, a.p.fs, a.p.n, a.p.win, toneBounds(a, p), p)
  // Preserve optional margins on the pre-existing public record shape.
  for (const row of result.products) if (Number.isNaN(row.margin)) delete row.margin
  return result
}
export type ToneResult = ReturnType<typeof measureTones>

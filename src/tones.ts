import * as kernel from '../_build/adc-kernel.mjs'
import { generatedSource, type Analysis } from './dsp'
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
  if (!kernel.validTones(p)) throw Error('请检查载波、积分区间和谱线半宽。')
}
export const twoTone = () => generatedSource(kernel.twoTone())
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

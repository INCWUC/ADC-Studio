import { exampleCounts as generate, measureDensity } from '../_build/adc-kernel.mjs'
import { histogram } from './models'

export type DensityOptions = {
  mode: 'ramp' | 'sine' | 'dc'
  fit: 'end' | 'best'
  bits: number
  span: number
  known: boolean
  peak: number
  center: number
  dnlLimit: number
  inlLimit: number
  offsetLimit: number
  gainLimit: number
  unit: 'LSB' | 'mV' | 'µV'
}
export const defaultDensity: DensityOptions = {
  mode: 'ramp',
  fit: 'end',
  bits: 10,
  span: 2,
  known: false,
  peak: 1.04,
  center: 0,
  dnlLimit: 1,
  inlLimit: 1,
  offsetLimit: 2,
  gainLimit: 2,
  unit: 'µV',
}
export type Density = ReturnType<typeof density>
export type Curve = 'dnl' | 'inl' | 'transition' | 'count' | 'percent'
export const minHits = 16
export function exampleCounts(o: DensityOptions) {
  const result = generate(o.bits, o.mode)
  if (!result) throw Error('静态分析支持 2 到 16 位。')
  return result
}
export function measureCodes(samples: Float64Array, o: DensityOptions, validBits = true) {
  if (!Number.isInteger(o.bits) || o.bits < 2 || o.bits > 16) throw Error('静态分析支持 2 到 16 位。')
  return density(histogram(samples, o.bits), o, validBits)
}
export function density(count: Float64Array, o: DensityOptions, validBits = true) {
  const result = Number.isInteger(o.bits) && measureDensity(count, o, validBits)
  if (!result) throw Error('请检查位宽、满量程和码字计数。')
  return result
}
export { densityRows } from '../_build/adc-kernel.mjs'

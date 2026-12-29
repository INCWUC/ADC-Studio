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
export function densityRows(r: Density, o: DensityOptions, tag: string) {
  const header = [
    'code',
    'count',
    'percent',
    'model_count',
    'DNL_LSB',
    'INL_lower_LSB',
    'transition_LSB',
    'flag',
    'source',
    'stimulus',
    'fit',
    'span_V',
    'offset_LSB',
    'gain_error_LSB',
    'sigma_LSB',
    'noise_V',
    'status',
    'peak_V',
    'center_V',
    'DNL_limit',
    'INL_limit',
    'offset_limit',
    'gain_limit',
    'note',
  ]
  const dc = o.mode === 'dc'
  return [
    header,
    ...Array.from(r.count, (v, k) => {
      const flag = Number.isFinite(r.dnl[k])
        ? !v
          ? r.expected[k] >= minHits
            ? 'suspect'
            : 'unobserved'
          : Math.abs(r.dnl[k]) >= o.dnlLimit
            ? 'width'
            : ''
        : ''
      return [
        k,
        v,
        r.percent[k],
        r.expected[k],
        r.dnl[k],
        r.inl[k],
        r.transition[k],
        flag,
        ...(k
          ? Array(header.length - 8).fill(undefined)
          : [
              tag,
              o.mode,
              dc ? '' : o.fit,
              o.span,
              r.offset,
              r.gain,
              dc ? r.sigma : undefined,
              dc ? r.sigma * r.lsb : undefined,
              dc ? '' : r.status,
              o.known && !dc ? o.peak : undefined,
              o.known && !dc ? o.center : undefined,
              o.dnlLimit,
              o.inlLimit,
              o.offsetLimit,
              o.gainLimit,
              dc ? 'DC' : o.known ? 'calibrated' : 'relative',
            ]),
      ].map((v) => (typeof v === 'number' && !Number.isFinite(v) ? undefined : v))
    }),
  ]
}

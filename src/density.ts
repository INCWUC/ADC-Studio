import { clamp, normal } from './dsp'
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
const failed = '未达标',
  review = '需复核',
  passed = '达标'
export const minHits = 16
// CDF of the stimulus, where x is measured in peak amplitudes about its centre.
function cdf(x: number, sine: boolean) {
  const u = clamp(x, -1, 1)
  return sine ? 0.5 + Math.asin(u) / Math.PI : (u + 1) / 2
}
function gaussian(x: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x))
  const p =
    0.3989422804014327 *
    Math.exp((-x * x) / 2) *
    t *
    (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + 1.330274429 * t))))
  return x >= 0 ? 1 - p : p
}
// Synthetic histograms use a known transfer characteristic and evenly spaced quantiles.
export function exampleCounts(o: DensityOptions) {
  const n = 2 ** o.bits,
    c = new Float64Array(n)
  if (o.mode === 'dc') {
    const rng = normal(471)
    for (let i = 0; i < 32768; i++) c[clamp(Math.round(n * 0.51 + 1.45 * rng()), 0, n - 1)]++
  } else {
    const total = n * 256
    let last = 0
    for (let k = 1; k < n; k++) {
      const x =
        k + 0.42 + (0.78 * k) / n + 0.49 * Math.sin((12 * Math.PI * k) / n) + 0.126 * Math.sin(2.5 * k)
      const sum = Math.round(total * cdf(((2 * x) / n - 1) / 1.04, o.mode === 'sine'))
      c[k - 1] = sum - last
      last = sum
    }
    c[n - 1] = total - last
  }
  return c
}
export function measureCodes(samples: Float64Array, o: DensityOptions, validBits = true) {
  if (!Number.isInteger(o.bits) || o.bits < 2 || o.bits > 16) throw Error('静态分析支持 2 到 16 位。')
  return density(histogram(samples, o.bits), o, validBits)
}
export function density(count: Float64Array, o: DensityOptions, validBits = true) {
  const n = count.length,
    total = count.reduce((s, x) => s + x, 0)
  if (
    !Number.isInteger(o.bits) ||
    o.bits < 2 ||
    o.bits > 16 ||
    n !== 2 ** o.bits ||
    !(o.span > 0 && o.peak > 0 && total > 0) ||
    !count.every((x) => Number.isFinite(x) && x >= 0)
  )
    throw Error('请检查位宽、满量程和码字计数。')
  const first = count.findIndex((x) => x > 0)
  let last = n - 1
  while (!count[last]) last--
  const lo = first + 1,
    hi = last,
    full = first === 0 && last === n - 1
  const dc = o.mode === 'dc',
    sine = o.mode === 'sine',
    enough = !dc && hi - lo >= 2
  const lsb = o.span / n,
    mean = count.reduce((s, v, i) => s + i * v, 0) / total
  const sigma = Math.sqrt(count.reduce((s, v, i) => s + v * (i - mean) ** 2, 0) / total)
  const series = () => new Float64Array(n).fill(NaN)
  const dnl = series(),
    inl = series(),
    transition = series(),
    expected = series(),
    percent = count.map((x) => (100 * x) / total)
  let dMin = NaN,
    dMax = NaN,
    iMin = NaN,
    iMax = NaN,
    offset = NaN,
    gain = NaN,
    minExpected = NaN
  const empty: number[] = [],
    suspect: number[] = [],
    wide: number[] = []
  if (dc && sigma > 0) {
    for (let k = first; k <= last; k++)
      expected[k] = total * (gaussian((k + 0.5 - mean) / sigma) - gaussian((k - 0.5 - mean) / sigma))
  }
  if (enough) {
    let cum = 0
    for (let k = lo; k <= hi; k++) {
      cum += count[k - 1]
      const f = cum / total
      transition[k] = sine ? -Math.cos(Math.PI * f) : 2 * f - 1
    }
    const mid = (lo + hi) / 2
    let slope = (transition[hi] - transition[lo]) / (hi - lo),
      intercept = transition[lo] - lo * slope
    if (o.fit === 'best') {
      let sx = 0,
        ss = 0,
        sy = 0
      for (let k = lo; k <= hi; k++) {
        const dx = k - mid
        sx += dx * transition[k]
        ss += dx * dx
        sy += transition[k]
      }
      slope = sx / ss
      intercept = sy / (hi - lo + 1) - mid * slope
    }
    if (slope > 0) {
      dMin = iMin = minExpected = Infinity
      dMax = iMax = -Infinity
      for (let k = lo; k <= hi; k++) {
        const t = transition[k],
          ideal = intercept + slope * k
        inl[k] = (t - ideal) / slope
        iMin = Math.min(iMin, inl[k])
        iMax = Math.max(iMax, inl[k])
        if (k < hi) {
          dnl[k] = (transition[k + 1] - t) / slope - 1
          dMin = Math.min(dMin, dnl[k])
          dMax = Math.max(dMax, dnl[k])
          expected[k] = total * (cdf(ideal + slope, sine) - cdf(ideal, sine))
          minExpected = Math.min(minExpected, expected[k])
          if (!count[k]) {
            empty.push(k)
            if (expected[k] >= minHits) suspect.push(k)
          } else if (Math.abs(dnl[k]) >= o.dnlLimit) wide.push(k)
        }
        transition[k] = o.known ? (o.center + o.peak * t + o.span / 2) / lsb : k + inl[k]
      }
      if (full && o.known) {
        offset = transition[1] - 1
        gain = transition[n - 1] - transition[1] - (n - 2)
      }
    }
  }
  const dPeak = Math.max(-dMin, dMax),
    iPeak = Math.max(-iMin, iMax)
  const qualified = validBits && full && minExpected >= minHits
  const grade = (x: number, limit: number) =>
    !qualified || !Number.isFinite(x) ? review : Math.abs(x) >= limit ? failed : passed
  const status = !qualified
    ? review
    : suspect.length ||
        wide.length ||
        iPeak >= o.inlLimit ||
        Math.abs(offset) >= o.offsetLimit ||
        Math.abs(gain) >= o.gainLimit
      ? failed
      : passed
  return {
    count,
    percent,
    transition,
    inl,
    dnl,
    expected,
    first,
    last,
    lo,
    hi,
    total,
    full,
    lsb,
    mean,
    sigma,
    empty,
    suspect,
    wide,
    dMin,
    dMax,
    iMin,
    iMax,
    dPeak,
    iPeak,
    offset,
    gain,
    minExpected,
    qualified,
    grade,
    status,
  }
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

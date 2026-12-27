import { analyze, dbp, defaults, num, tau, type Source, type WindowName } from './dsp'

export type FirPlan = { factor: number; taps: number; pass: number; cyclic: boolean }
export const ratios = [2, 4, 8, 16, 32, 64, 128]
export const firDefault: FirPlan = { factor: 0, taps: 127, pass: 0.8, cyclic: false }
export function checkFir(p: FirPlan) {
  if (
    !p ||
    !(p.factor === 0 || ratios.includes(p.factor)) ||
    ![31, 63, 127, 255].includes(p.taps) ||
    ![0.5, 0.6, 0.7, 0.8, 0.9].includes(p.pass) ||
    typeof p.cyclic !== 'boolean'
  )
    throw Error('抽取设置不合法。')
}
export function actualPlan(p: FirPlan, osr: number) {
  return { ...p, factor: p.factor || ratios.filter((x) => x <= osr).at(-1) || 2 }
}
function i0(x: number) {
  let y = 1,
    s = 1
  for (let n = 1; n < 50; n++) {
    y *= (x * x) / (4 * n * n)
    s += y
    if (y < 1e-16 * s) break
  }
  return s
}
// Unity DC gain and exactly one-half centre tap. Every other coefficient
// except the centre is zero, so paired input samples share one multiply.
export function halfband(n: number) {
  if (![31, 63, 127, 255].includes(n)) throw Error('不支持的半带滤波器长度。')
  const h = (n - 1) / 2,
    beta = n === 31 ? 5 : n === 63 ? 8.5 : n === 127 ? 12 : 15
  const b = new Float64Array(n)
  let sum = 0
  for (let k = 1; k <= h; k += 2) {
    const value = ((k % 4 === 1 ? 1 : -1) * i0(beta * Math.sqrt(1 - (k / h) ** 2))) / k
    b[h - k] = b[h + k] = value
    sum += value
  }
  for (let k = 1; k <= h; k += 2) b[h - k] = b[h + k] = b[h + k] / (4 * sum)
  b[h] = 0.5
  return b
}
export function firResponse(p: FirPlan) {
  checkFir(p)
  if (!p.factor) throw Error('需要明确的抽取倍率。')
  const b = halfband(p.taps),
    h = (p.taps - 1) / 2,
    D = p.factor
  function amplitude(f: number) {
    let v = 1
    for (let stage = 1; stage < D; stage *= 2) {
      const z = Math.cos(tau * f * stage),
        m = 4 * z * z - 2
      let last = z,
        cur = z,
        out = 0.5
      for (let k = 1; k <= h; k += 2) {
        out += 2 * b[h + k] * cur
        const next = m * cur - last
        last = cur
        cur = next
      }
      v *= out
    }
    return v
  }
  const pass = p.pass / (2 * D),
    stop = (2 - p.pass) / (2 * D)
  let ripple = 0,
    rejection = -Infinity
  for (let j = 0; j <= 2048; j++) {
    const mag = amplitude((pass * j) / 2048)
    ripple = Math.max(ripple, Math.abs(dbp(mag * mag)))
  }
  // Include the exact stop edge and resolve ripples even at the highest ratio.
  const steps = Math.max(8192, D * 256)
  for (let j = 0; j <= steps; j++) {
    const mag = amplitude(stop + ((0.5 - stop) * j) / steps)
    rejection = Math.max(rejection, dbp(mag * mag))
  }
  const curve = Float64Array.from({ length: 2049 }, (_, i) =>
    Math.max(-180, dbp(amplitude(i / (2048 * D)) ** 2)),
  )
  return { b, ripple, rejection, pass, stop, curve, delay: h * (D - 1) }
}
export function decimate(x: Float64Array, p: FirPlan) {
  checkFir(p)
  const D = p.factor
  if (!D) throw Error('请先确定抽取倍率。')
  if (p.cyclic && x.length % D) throw Error('周期延拓要求点数能被倍率整除，请调整 FFT 点数或改用有效区间。')
  const b = halfband(p.taps),
    h = (p.taps - 1) / 2
  const delay = h * (D - 1)
  const minimum = 64 * D + (p.cyclic ? 0 : delay * 2) - (p.cyclic ? 0 : D - 1)
  if (x.length < minimum)
    throw Error('抽取后不足 64 点。此设置至少需要 ' + num(minimum) + ' 个输入样本，请增加点数或降低倍率。')
  let y = x
  const counts: number[] = []
  for (let step = 1; step < D; step *= 2) {
    const n = y.length
    const next = new Float64Array(p.cyclic ? n / 2 : Math.ceil((n - 2 * h) / 2))
    for (let j = 0; j < next.length; j++) {
      const centre = 2 * j + (p.cyclic ? 0 : h)
      let sum = 0.5 * y[centre]
      if (centre < h || centre + h >= n) {
        for (let k = 1; k <= h; k += 2)
          sum += b[h + k] * (y[(((centre - k) % n) + n) % n] + y[(centre + k) % n])
      } else {
        for (let k = 1; k <= h; k += 2) sum += b[h + k] * (y[centre - k] + y[centre + k])
      }
      next[j] = sum
    }
    counts.push(next.length)
    y = next
  }
  return { samples: y, counts, delay, first: p.cyclic ? 0 : delay }
}
export type FirInput = {
  x: Float64Array
  p: FirPlan
  fs: number
  start: number
  name: string
  win: WindowName
  fin: number
  nh: number
}
export function filterRecord({ x, p, fs, start, name, win, fin, nh }: FirInput) {
  const y = decimate(x, p)
  const rate = fs / p.factor,
    n = y.samples.length
  const inBand = fin >= rate / n && fin < (rate * p.pass) / 2
  if (rate < 0.001) throw Error('抽取后的采样率小于 0.001 Hz。')
  const times = Float64Array.from({ length: n }, (_, i) => start + (y.first + i * p.factor) / fs)
  if (!times.every((v, k) => Number.isFinite(v) && (!k || v > times[k - 1])))
    throw Error('输出时间精度不足，请将输入时间轴平移至零附近。')
  const source: Source = {
    samples: y.samples,
    times,
    name: name.replace(/\.[^/.]+$/, '') + '_FIRx' + p.factor + '.csv',
    params: {
      ...defaults,
      fs: rate,
      n,
      osr: 1 / p.pass,
      win: p.cyclic ? win : 'BH7',
      nh,
      ...(inBand ? { search: 'manual', fin } : { search: 'band' }),
    },
    note:
      '多级 2× 半带 FIR · 每级 ' +
      p.taps +
      ' 抽头 · ' +
      (p.cyclic ? '周期延拓' : '裁去瞬态') +
      ' · 时间已补偿群延迟',
  }
  return {
    a: analyze(source, source.params),
    counts: y.counts,
    first: y.first,
    inBand,
    response: firResponse(p),
  }
}
export type FirResult = ReturnType<typeof filterRecord>

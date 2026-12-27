import { type Network, type Coeff, convertSar, quantize, reconstruct, validCoeff } from './sarCore'
import { type Source, defaults, analyze } from './dsp'
import type { Dataset } from './cadence'

export type Records = { x: Float64Array; masks: Uint32Array; name: string }
export function sarRecords(a: Network, n = Math.max(8192, 4 * a.M), sine = false): Records {
  const x = new Float64Array(n),
    masks = new Uint32Array(n)
  for (let i = 0; i < n; i++) {
    // Permute a uniform ramp so successive LMS updates see different decisions.
    x[i] = a.M * (sine ? 0.5 + 0.47 * Math.sin((2 * Math.PI * 823 * i) / n) : (((i * 4051) % n) + 0.5) / n)
    masks[i] = convertSar(a, x[i]).mask
  }
  return { x, masks, name: sine ? '独立相干正弦' : '均匀前台激励' }
}
export function trainingRows(a: Network, r: Records) {
  return [
    ['VIN', ...a.c.weights.map((_, i) => 'D' + (i + 1))],
    ...Array.from(r.x, (v, j) => [(v * a.c.vref) / a.M, ...a.c.weights.map((_, i) => (r.masks[j] >> i) & 1)]),
  ]
}
export function recordsFromFile(d: Dataset, a: Network, needReference = true): Records {
  const find = (name: string) => {
    const cols = d.cols.filter(
      (c) =>
        c.name
          .trim()
          .replace(/^[\/]/, '')
          .replace(/\s*(?:\(V\)|\[V\])$/i, '')
          .toUpperCase() === name,
    )
    if (cols.length !== 1)
      throw Error('需要唯一的 ' + name + ' 列。请按每次转换一行导出判决，最终 DOUT 无法恢复逐次判决。')
    return cols[0]
  }
  const cols = a.c.weights.map((_, i) => find('D' + (i + 1)))
  const v = needReference ? find('VIN') : undefined
  const n = cols[0].v.length
  if (n < 64 || n > 65536) throw Error('校准文件需要 64–65,536 行。')
  const ref = d.cols[cols[0].clockOf ?? -1]
  if (ref && !needReference) {
    const period = 1e-6 / a.c.fs
    if (
      ref.v.length !== n ||
      !ref.v.every(
        (t, i) =>
          Number.isFinite(t) &&
          (!i || Math.abs(((t - ref.v[i - 1]) * (ref.scale || 1)) / period - 1) <= 0.005),
      )
    )
      throw Error('验证时间间隔与设计采样率不符，请检查时标或重新等间距取样。')
  }
  for (const col of v ? [v, ...cols] : cols) {
    if (col.v.length !== n) throw Error('各列长度必须一致。')
    const time = d.cols[col.clockOf ?? -1]
    if (
      time !== ref &&
      (!time ||
        !ref ||
        !time.v.every((t, i) => Math.abs(t * (time.scale || 1) - ref.v[i] * (ref.scale || 1)) < 1e-15))
    )
      throw Error('独立时间轴未对齐，请先按转换时刻输出判决。')
  }
  const x = new Float64Array(n),
    masks = new Uint32Array(n)
  for (let j = 0; j < n; j++) {
    if (v) {
      x[j] = (a.M * v.v[j]) / a.c.vref
      if (!(x[j] >= 0 && x[j] <= a.M)) throw Error('第 ' + (j + 1) + ' 行 VIN 超出 0 至 Vref。')
    }
    for (let i = 0; i < a.n; i++) {
      const b = cols[i].v[j]
      if (b !== 0 && b !== 1) throw Error('D' + (i + 1) + ' 必须是判决值 0 或 1。')
      masks[j] |= b << i
    }
  }
  return { name: d.name, x, masks }
}
const raw = (a: Network) => ({ weights: a.c.weights, bias: 0 })
// Orthogonalize the actual decision columns with Householder reflectors.
// Include an intercept. Reject rank loss rather than silently fitting unused bits.
export function solveFit(a: Network, r: Records): Coeff {
  const gain = a.c.fit === 'gain'
  const cols = gain ? 2 : a.n + 1,
    m = r.x.length
  const colsData = Array.from({ length: cols }, (_, i) =>
    Float64Array.from(r.masks, (v) => (!i ? 1 : gain ? reconstruct(v, raw(a)) : (v >> (i - 1)) & 1)),
  )
  const y = r.x.map((v) => v - 0.5)
  for (let i = 0; i < cols; i++) {
    const v = colsData[i]
    let norm = 0
    for (let j = i; j < m; j++) norm += v[j] * v[j]
    if (norm < 1e-14 * m) throw Error('判决矩阵不满秩。请扩大激励覆盖，检查固定列或重复位。')
    const diag = v[i] >= 0 ? -Math.sqrt(norm) : Math.sqrt(norm)
    v[i] -= diag
    const factor = 1 / (norm + Math.abs(v[i] + diag) * Math.abs(diag))
    for (let k = i + 1; k <= cols; k++) {
      const col = k === cols ? y : colsData[k]
      let dot = 0
      for (let j = i; j < m; j++) dot += v[j] * col[j]
      dot *= factor
      for (let j = i; j < m; j++) col[j] -= dot * v[j]
    }
    v[i] = diag
  }
  const out = Array(cols).fill(0) as number[]
  for (let i = cols - 1; i >= 0; i--) {
    let value = y[i]
    for (let j = i + 1; j < cols; j++) value -= out[j] * colsData[j][i]
    out[i] = value / colsData[i][i]
  }
  return { weights: gain ? a.c.weights.map((w) => w * out[1]) : out.slice(1), bias: out[0] }
}
export function calibrate(a: Network, r: Records) {
  const { fit, epochs, rate } = a.c
  if (fit === 'manual') return a.c.correction
  const ls = solveFit(a, r)
  if (fit !== 'lms') return ls
  // Use signed features {-1,+1} to reduce correlation with the DC column.
  const w = a.c.weights.map((x) => x / 2)
  let b = w.reduce((s, v) => s + v, 0)
  for (let e = 0; e < epochs; e++)
    for (let j = 0; j < r.x.length; j++) {
      const mask = r.masks[j]
      let pred = b
      for (let k = 0; k < w.length; k++) pred += mask & (1 << k) ? w[k] : -w[k]
      const update = (rate * (r.x[j] - 0.5 - pred)) / (w.length + 1)
      for (let k = 0; k < w.length; k++) w[k] += mask & (1 << k) ? update : -update
      b += update
    }
  return { weights: w.map((v) => 2 * v), bias: b - w.reduce((s, v) => s + v, 0) }
}
export function errorRms(r: Records, c: Coeff) {
  let e = 0
  for (let j = 0; j < r.x.length; j++) e += (r.x[j] - 0.5 - reconstruct(r.masks[j], c)) ** 2
  return Math.sqrt(e / r.x.length)
}
export function evaluateFit(a: Network, r: Records, coef: Coeff, external = false) {
  if (!validCoeff(coef, a.n)) throw Error('拟合系数无效，请检查激励和位顺序。')
  const samples = (c: Coeff, name: string) => {
    const s: Source = {
      name: 'SAR_' + name + '.csv',
      samples: Float64Array.from(r.masks, (m) => (2 * quantize(reconstruct(m, c), a.M)) / a.M - 1),
      bits: a.c.bits,
      params: { ...defaults, n: r.x.length, fs: a.c.fs * 1e6, win: external ? 'Hann' : 'Rectangular' },
      note: r.name + ' · 数字位权重构',
    }
    return analyze(s, s.params)
  }
  return { before: samples(raw(a), 'raw'), after: samples(coef, 'calibrated') }
}

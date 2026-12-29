import * as kernel from '../_build/adc-kernel.mjs'
import { type Network, type Coeff, validCoeff } from './sarCore'
import { type Source, defaults, analyze } from './dsp'
import type { Dataset } from './cadence'

export type Records = { x: Float64Array; masks: Uint32Array; name: string }
export function sarRecords(a: Network, n = Math.max(8192, 4 * a.M), sine = false): Records {
  const records = kernel.sarRecords(a, n, sine)
  if (!records) throw Error('校准记录长度无效。')
  return records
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
  return kernel.packDecisions(
    a,
    cols.map((c) => c.v),
    v?.v ?? new Float64Array(),
    !!v,
    d.name,
  )
}
const raw = (a: Network) => ({ weights: a.c.weights, bias: 0 })
function fit(a: Network, r: Records, onlyLs: boolean) {
  const result = kernel.calibrate(a, r, onlyLs)
  if (!result) throw Error('判决矩阵不满秩。请扩大激励覆盖，检查固定列或重复位。')
  return result
}
export const solveFit = (a: Network, r: Records) => fit(a, r, true)
export const calibrate = (a: Network, r: Records) => fit(a, r, false)
export const errorRms = kernel.errorRms
export function evaluateFit(a: Network, r: Records, coef: Coeff, external = false) {
  if (!validCoeff(coef, a.n)) throw Error('拟合系数无效，请检查激励和位顺序。')
  const samples = (c: Coeff, name: string) => {
    const s: Source = {
      name: 'SAR_' + name + '.csv',
      samples: kernel.reconstructed(a, r, c),
      bits: a.c.bits,
      params: { ...defaults, n: r.x.length, fs: a.c.fs * 1e6, win: external ? 'Hann' : 'Rectangular' },
      note: r.name + ' · 数字位权重构',
    }
    return analyze(s, s.params)
  }
  return { before: samples(raw(a), 'raw'), after: samples(coef, 'calibrated') }
}

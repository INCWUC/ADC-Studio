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
export const trainingRows = kernel.trainingRows
export function recordsFromFile(d: Dataset, a: Network, needReference = true): Records {
  const fields = d.cols.map((c) => ({
    name: c.name,
    values: c.v,
    axis: c.clockOf ?? -1,
    scale: c.scale || 1,
  }))
  return kernel.readDecisions(a, fields, needReference, d.name)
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

export const evaluateCalibration = kernel.evaluateCalibration

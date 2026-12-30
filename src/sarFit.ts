import * as kernel from '../_build/adc-kernel.mjs'
import type { Network, Coeff } from './sarCore'
import type { Dataset } from './cadence'

export type Records = { x: Float64Array; masks: Uint32Array; name: string }
export function sarRecords(a: Network, n = Math.max(8192, 4 * a.M), sine = false): Records {
  const records = kernel.sarRecords(a, n, sine)
  if (!records) throw Error('校准记录长度无效。')
  return records
}
export const trainingRows = kernel.trainingRows
export function recordsFromFile(d: Dataset, a: Network, needReference = true): Records {
  return kernel.readDecisions(a, d, needReference)
}
function fit(a: Network, r: Records, onlyLs: boolean) {
  const result = kernel.calibrate(a, r, onlyLs)
  if (!result) throw Error('判决矩阵不满秩。请扩大激励覆盖，检查固定列或重复位。')
  return result
}
export const solveFit = (a: Network, r: Records) => fit(a, r, true)
export const calibrate = (a: Network, r: Records) => fit(a, r, false)
export const errorRms = kernel.errorRms
export function evaluateFit(a: Network, r: Records, coef: Coeff, external = false) {
  return kernel.evaluateFit(a, r, coef, external)
}

export const evaluateCalibration = kernel.evaluateCalibration

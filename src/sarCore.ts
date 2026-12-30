import { defaults, type Source } from './dsp'
import * as sar from '../_build/adc-kernel.mjs'

// Weights and conversion thresholds are in target ADC LSB. Physical values are fF, V, ns.
export type Strategy = 'conventional' | 'vcm' | 'mcs' | 'mono' | 'split' | 'custom'
export type FitMethod = 'ls' | 'lms' | 'gain' | 'manual'
export const strategies: [Strategy, string][] = [
  ['conventional', '传统试探'],
  ['vcm', 'VCM 试探'],
  ['mcs', 'MCS'],
  ['mono', '单调下降'],
  ['split', '分半切换'],
  ['custom', '自定义'],
]
export type Coeff = { weights: number[]; bias: number }
export type SarConfig = {
  bits: number
  weights: number[]
  trim: number[]
  sections: number
  cu: number
  dummy: number
  density: number
  top: number
  bridgePar: number
  bottom: number
  sigma: number
  seed: number
  vref: number
  fs: number
  input: number
  tau: number
  time: number
  offset: number
  strategy: Strategy
  pattern: string[]
  centered: boolean
  runs: number
  dLimit: number
  iLimit: number
  fit: FitMethod
  rate: number
  epochs: number
  correction: Coeff
}
export const presetWeights = sar.presetWeights
export function replaceWeights(bits: number, weights: number[]) {
  const { trim, pattern, correction } = sar.withWeights(bits, weights)
  return { bits, weights, trim, pattern, correction }
}
export function defaultSar(): SarConfig {
  const c = sar.defaultSar()
  return { ...c, correction: { ...c.correction } }
}
export const validCoeff = sar.validCoefficients
export function checkSar(c: SarConfig) {
  const issue = sar.sarIssue(c)
  if (issue) throw Error(issue)
  return c
}
export function buildSar(config: SarConfig, seed = config.seed) {
  const network = sar.buildSar(checkSar(config), seed)
  if (!network) throw Error('SAR 参数超出范围。')
  return { ...network, M: 2 ** config.bits }
}
export type Network = ReturnType<typeof buildSar>
export const spectreSar = sar.spectreSar
export type Step = {
  noise: number
  trial: number
  settled: number
  decision: number
  dac: number
  residual: number
  digital: number
}
export const { quantize, reconstruct, redundancy } = sar
export function convertSar(a: Network, x: number, log?: Step[], drawNoise?: () => number) {
  return sar.convertSar(a, x, !!log, log ? (row) => log.push(row) : undefined, !!drawNoise, drawNoise)
}
export function transferSar(a: Network, coef: Coeff = { weights: a.c.weights, bias: 0 }) {
  const data = sar.transferSar(a, coef)
  if (!data) throw Error('请核对校准系数。')
  return data
}
export function sarStream(a: Network, length = 8192) {
  const out = sar.sarStream(a, length)
  if (!out) throw Error('样本数量无效。')
  const { samples, residual } = out
  const source: Source = {
    samples,
    bits: a.c.bits,
    name: 'SAR_' + a.c.bits + 'bit_' + a.n + 'cycles.csv',
    params: { ...defaults, n: length, fs: a.c.fs * 1e6, win: 'Rectangular' },
    note: '逐次逼近行为模型 · 固定失配与一阶建立',
  }
  return { source, residual }
}
export function yieldRow(c: SarConfig, index: number) {
  const result = sar.yieldRow(c, index)
  if (!result) throw Error('请核对 SAR 配置或试验编号。')
  return result
}

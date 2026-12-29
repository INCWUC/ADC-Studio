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
  return {
    bits,
    weights,
    trim: weights.map(() => 0),
    pattern: weights.map((_, i) => (i % 2 ? 'mono' : 'mcs')),
    correction: { bias: 0, weights: weights.slice() },
  }
}
export function defaultSar(): SarConfig {
  const c = sar.defaultSar()
  return { ...c, correction: { ...c.correction } }
}
export function validCoeff(c: Coeff, n: number) {
  return (
    c &&
    Array.isArray(c.weights) &&
    c.weights.length === n &&
    [...c.weights, c.bias].every((x) => Number.isFinite(x) && Math.abs(x) <= 1e6)
  )
}
export function checkSar(c: SarConfig) {
  const int = (x: number, min: number, max: number) => Number.isInteger(x) && x >= min && x <= max
  const valid = (x: number, min: number, max: number) => Number.isFinite(x) && x >= min && x <= max
  if (
    !c ||
    typeof c.centered !== 'boolean' ||
    !int(c.bits, 4, 14) ||
    !Array.isArray(c.weights) ||
    !int(c.weights.length, c.bits, c.bits + 4) ||
    !c.weights.every((v) => valid(v, 0.001, 2 ** c.bits))
  )
    throw Error('目标 4–14 bit，比较次数为位宽至位宽 + 4。各位权需在 0.001 与满量程之间。')
  const n = c.weights.length
  if (
    !Array.isArray(c.trim) ||
    !Array.isArray(c.pattern) ||
    c.trim.length !== n ||
    c.pattern.length !== n ||
    !c.trim.every((v) => valid(v, -90, 100)) ||
    !c.pattern.every((v) => ['mcs', 'mono', 'up', 'hold', 'split'].includes(v)) ||
    !strategies.some(([id]) => c.strategy === id) ||
    !validCoeff(c.correction, n) ||
    !['ls', 'lms', 'gain', 'manual'].includes(c.fit)
  )
    throw Error('请核对 SAR 各位配置和校准系数。')
  if (
    !(
      int(c.sections, 1, 3) &&
      valid(c.cu, 0.01, 1e4) &&
      valid(c.dummy, 0.001, 1e4) &&
      valid(c.density, 0.01, 1e4) &&
      valid(c.top, 0, 1e5) &&
      valid(c.bridgePar, 0, 1e5) &&
      valid(c.bottom, 0, 100) &&
      valid(c.sigma, 0, 30) &&
      int(c.seed, 1, 1e8) &&
      valid(c.vref, 0.01, 20) &&
      valid(c.fs, 0.001, 1e5) &&
      valid(c.input, 0, 1) &&
      valid(c.tau, 0, 1e4) &&
      valid(c.time, 0.001, 1e5) &&
      valid(c.offset, -100, 100) &&
      int(c.runs, 1, 1024) &&
      valid(c.dLimit, 0.001, 1e5) &&
      valid(c.iLimit, 0.001, 1e5) &&
      valid(c.rate, 0.0001, 1.9) &&
      int(c.epochs, 1, 100)
    )
  )
    throw Error('SAR 参数超出范围。')
  return c
}
export function buildSar(config: SarConfig, seed = config.seed) {
  const network = sar.buildSar(checkSar(config), seed)
  if (!network) throw Error('SAR 参数超出范围。')
  return { ...network, M: 2 ** config.bits }
}
export type Network = ReturnType<typeof buildSar>
export function spectreSar(a: Network) {
  const { c, group, p, m } = a
  const pins = Array.from({ length: a.n }, (_, i) => 'p' + (i + 1) + ' n' + (i + 1)).join(' ')
  const lines = [
    'simulator lang=spectre',
    '// ADC Studio - drive the bottom ports and add external switches and sampling.',
    '// Decision order D1 ... D' + a.n + '; all C in fF. P/N mismatch seed ' + c.seed,
    'subckt sar_cdac (tp tn ' + pins + ' vss)',
  ]
  for (const [side, d] of [
    ['p', p],
    ['n', m],
  ] as const) {
    const top = (k: number) => (k ? side + 'x' + k : 't' + side)
    const cap = (id: string, x: string, y: string, v: number) => {
      if (v > 0) lines.push('C' + side + id + ' (' + x + ' ' + y + ') capacitor c=' + v.toPrecision(12) + 'f')
    }
    d.caps.forEach((v, i) => {
      const pin = side + (i + 1)
      cap('b' + i, top(group[i]), pin, v)
      cap('bp' + i, pin, 'vss', (v * c.bottom) / 100)
    })
    cap('d', top(c.sections - 1), 'vss', d.dummy)
    cap('t', top(0), 'vss', c.top)
    d.bridges.forEach((v, k) => {
      cap('br' + k, top(k), top(k + 1), v)
      cap('x' + k, top(k + 1), 'vss', c.bridgePar)
    })
  }
  return lines.concat('ends sar_cdac').join('\n')
}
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

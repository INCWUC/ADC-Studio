import { clamp, normal, defaults, type Source } from './dsp'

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
export function presetWeights(bits: number, extra: number) {
  const w = Array.from({ length: bits }, (_, i) => 2 ** (bits - 1 - i))
  for (let k = 0; k < extra; k++) {
    const x = w.shift()!
    const piece = Math.max(1, Math.floor(x / 4))
    w.push(x - piece, piece)
    w.sort((a, b) => b - a)
  }
  return w
}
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
  const init = replaceWeights(10, presetWeights(10, 2))
  init.trim[0] = 0.3
  return {
    ...init,
    sections: 1,
    cu: 2,
    dummy: 1,
    density: 2,
    top: 0,
    bridgePar: 0,
    bottom: 2,
    sigma: 2,
    seed: 41,
    vref: 1.2,
    fs: 10,
    input: 0.683,
    tau: 0.12,
    time: 1.4,
    offset: 0,
    strategy: 'mcs',
    runs: 64,
    dLimit: 1,
    iLimit: 2,
    fit: 'ls',
    rate: 0.12,
    epochs: 10,
    centered: false,
  }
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
const sum = (a: number[]) => a.reduce((x, y) => x + y, 0)
// Ground the bottom plates, invert the small nodal capacitance matrix.
// Column g then gives every floating-node response per fC injected at group g.
function inverse(input: number[][]) {
  const n = input.length,
    a = input.map((r, i) => [...r, ...r.map((_, j) => Number(i === j))])
  for (let k = 0; k < n; k++) {
    const diag = a[k][k]
    for (let j = 0; j < 2 * n; j++) a[k][j] /= diag
    for (let i = 0; i < n; i++)
      if (i !== k) {
        const ratio = a[i][k]
        for (let j = 0; j < 2 * n; j++) a[i][j] -= ratio * a[k][j]
      }
  }
  return a.map((r) => r.slice(n))
}
export function buildSar(config: SarConfig, seed = config.seed) {
  const c = checkSar(config),
    n = c.weights.length,
    M = 2 ** c.bits,
    g = c.sections
  // Decorrelate consecutive experiment seeds before drawing the first unit.
  const rng = normal(Math.imul(seed, 0x9e3779b1))
  for (let i = 0; i < 8; i++) rng()
  const cuts = Array.from({ length: g }, (_, j) => Math.ceil(((j + 1) * n) / g))
  const group = c.weights.map((_, i) => cuts.findIndex((k) => i < k))
  const factor = cuts.map((k) => 2 ** (n - k))
  const units = c.weights.map((w, i) => w / factor[group[i]])
  // Auto-size each bridge for the ideal one-unit dummy and nominal weights.
  const sizes = cuts.slice(0, -1).map((k, i) => (sum(c.weights.slice(k)) + 1) / (factor[i] - factor[i + 1]))
  const draw = (u: number) => c.cu * Math.max(u * 0.01, u + (rng() * Math.sqrt(u) * c.sigma) / 100)
  const side = () => {
    const caps = units.map((v, i) => draw(v) * (1 + c.trim[i] / 100)),
      bridges = sizes.map(draw),
      dummy = draw(c.dummy)
    const mat = cuts.map((_, i) => cuts.map((_, j) => (i === j ? (i === 0 ? c.top : c.bridgePar) : 0)))
    mat[g - 1][g - 1] += dummy
    caps.forEach((v, i) => (mat[group[i]][group[i]] += v))
    bridges.forEach((v, i) => {
      mat[i][i] += v
      mat[i + 1][i + 1] += v
      mat[i][i + 1] -= v
      mat[i + 1][i] -= v
    })
    const inv = inverse(mat)
    const weights = caps.map((v, i) => M * v * inv[0][group[i]])
    return { caps, dummy, bridges, inv, mat, weights, total: sum(caps) + sum(bridges) + dummy }
  }
  const p = side(),
    m = side()
  const actual = p.weights.map((v, i) => (v + m.weights[i]) / 2)
  const decay = c.tau > 0 ? Math.exp(-c.time / c.tau) : 0
  const shift = c.weights.map((w, i) =>
    c.centered ? Math.max(0, sum(c.weights.slice(i + 1)) + 1 - w) / 2 : 0,
  )
  return { c, M, n, group, units, p, m, actual, area: (p.total + m.total) / c.density, decay, shift }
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
export const quantize = (x: number, M: number) => clamp(Math.round(x), 0, M - 1)
export function convertSar(a: Network, x: number, log?: Step[], drawNoise?: () => number) {
  let dac = 0,
    prev = 0,
    word = 0,
    mask = 0
  for (let i = 0; i < a.n; i++) {
    const trial = dac + a.actual[i],
      settled = trial + (prev - trial) * a.decay
    // Noise is drawn at each decision and is not sampled back onto the CDAC.
    const noise = drawNoise?.() ?? 0
    const decision = Number(x + a.c.offset + noise >= settled + a.shift[i] - 1e-10)
    if (decision) {
      dac = trial
      word += a.c.weights[i]
      mask += 1 << i
    }
    prev = settled
    log?.push({ trial, settled, decision, dac, residual: x - dac, digital: word, noise })
  }
  return { mask, word, code: quantize(word, a.M), dac, residual: x - dac }
}
export function reconstruct(mask: number, c: Coeff) {
  let v = c.bias
  for (let i = 0; i < c.weights.length; i++) if (mask & (1 << i)) v += c.weights[i]
  return v
}
// Exact interval traversal for a deterministic comparator. No ramp sampling noise.
export function transferSar(a: Network, coef: Coeff = { weights: a.c.weights, bias: 0 }) {
  const { M, n } = a,
    width = new Float64Array(M)
  let last = -1,
    reversals = 0
  function visit(i: number, lo: number, hi: number, dac: number, prev: number, word: number) {
    if (hi - lo < 1e-11) return
    if (i === n) {
      const code = quantize(word, M)
      width[code] += hi - lo
      if (code < last) reversals++
      last = code
      return
    }
    const trial = dac + a.actual[i],
      level = trial + (prev - trial) * a.decay
    const split = clamp(level + a.shift[i] - a.c.offset, lo, hi)
    if (split > lo) visit(i + 1, lo, split, dac, level, word)
    if (split < hi) visit(i + 1, split, hi, trial, level, word + coef.weights[i])
  }
  visit(0, 0, M, 0, 0, coef.bias)
  const dnl = width.map((v) => v - 1),
    inl = new Float64Array(M)
  let missing = 0,
    dPeak = 0,
    iPeak = 0,
    running = 0
  for (let i = 0; i < M; i++) {
    if (width[i] < 1e-9) missing++
    inl[i] = running
    running += dnl[i]
    dPeak = Math.max(dPeak, Math.abs(dnl[i]))
    iPeak = Math.max(iPeak, Math.abs(inl[i]))
  }
  return { width, dnl, inl, missing, dPeak, iPeak: reversals ? NaN : iPeak, reversals }
}
export function redundancy(a: Network) {
  const { c, M, actual } = a
  // A set bit s marks a reachable integer sum. Decimal weights keep exact real bounds.
  const integer = c.weights.every(Number.isInteger)
  const seen = new Uint8Array(M)
  seen[0] = 1
  if (integer) for (const w of c.weights) for (let k = M - 1; k >= w; k--) seen[k] |= seen[k - w]
  // The reconstruction clamps all sums at or above full scale to the last code.
  if (integer && sum(c.weights) >= M - 1) seen[M - 1] = 1
  const gaps: number[] = []
  if (integer)
    seen.forEach((v, i) => {
      if (!v) gaps.push(i)
    })
  let previous = 0
  const rows = actual.map((w, i) => {
    const tail = sum(actual.slice(i + 1))
    const overlap = tail + 1 - w,
      nominal = sum(c.weights.slice(i + 1)) + 1 - c.weights[i]
    const step = i ? Math.max(w, Math.abs(actual[i - 1] - w)) : w
    const early = a.shift[i] + 0.5,
      late = overlap - a.shift[i] + 0.5
    const budget = Math.min(early - c.offset, late + c.offset)
    const jump = step + previous
    previous = jump * a.decay
    return {
      nominal,
      overlap,
      tail,
      step,
      early,
      late,
      bound: previous,
      margin: budget - previous,
      required: budget <= 0 ? NaN : c.tau * Math.max(0, Math.log(jump / budget)),
    }
  })
  return { rows, integer, gaps }
}
export function sarStream(a: Network, length = 8192) {
  const samples = new Float64Array(length),
    residual = new Float64Array(length)
  for (let j = 0; j < length; j++) {
    const x = a.M * (0.5 + 0.47 * Math.sin((2 * Math.PI * 823 * j) / length))
    const v = convertSar(a, x)
    samples[j] = (2 * v.code) / a.M - 1
    residual[j] = (v.residual * a.c.vref) / a.M
  }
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
  const seed = ((c.seed - 1 + index) % 100000000) + 1
  const a = buildSar(c, seed),
    t = transferSar(a)
  return {
    seed,
    dnl: t.dPeak,
    inl: t.iPeak,
    missing: t.missing,
    reversals: t.reversals,
    pass: !t.missing && !t.reversals && t.dPeak < c.dLimit && t.iPeak < c.iLimit,
  }
}

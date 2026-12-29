import * as engine from '../_build/adc-kernel.mjs'
import {
  amp,
  analyze,
  clamp,
  dbp,
  defaults,
  normal,
  tau,
  winTypes,
  widthFor,
  type Analysis,
  type WindowName,
  type Source,
} from './dsp'
import { poly, type RootPoint } from './models'
import {
  buildSar,
  checkSar,
  convertSar,
  defaultSar,
  presetWeights,
  reconstruct,
  replaceWeights,
  type Network,
  type SarConfig,
  type Step,
} from './sarCore'

export type Architecture = 'SAR' | 'EF1' | 'EF2' | 'EF3' | 'Passive' | 'CIFF' | 'CIFF2' | 'Hybrid' | 'Custom'
export const architectures: [Architecture, string][] = [
  ['SAR', '普通 SAR'],
  ['EF1', '一阶 EF'],
  ['EF2', '二阶 EF'],
  ['EF3', '三阶 EF'],
  ['CIFF', '一阶 CIFF'],
  ['CIFF2', '二阶 CIFF'],
  ['Hybrid', '混合 EF + CIFF'],
  ['Passive', '无源共享 · 一阶 EF'],
  ['Custom', '自定义 NTF · EF'],
]
export type Design = { zeros: RootPoint[]; poles: RootPoint[] }
export function designPreset(order: number): Design {
  const design = engine.designPreset(order)
  if (!design) throw Error('只支持一至三阶设计。')
  return {
    ...design,
    zeros: design.zeros.map((pt) => ({ ...pt })),
    poles: design.poles.map((pt) => ({ ...pt })),
  }
}
export const oversampling = [2, 4, 8, 16, 32, 64, 128]
export const lengths = [4096, 8192, 16384, 32768, 65536]
export const omissions = {
  sigma: '随机失配',
  trim: '系统偏差',
  par: '节点寄生',
  offset: '比较失调',
  tau: '建立误差',
} as const
export type Omission = keyof typeof omissions
export const omitKeys = Object.keys(omissions) as Omission[]
export type LoopConfig = {
  loop: Architecture
  shared: boolean
  fs: number
  bits: number
  output: 'nominal' | 'calibrated' | 'physical'
  quantized: boolean
  omit: Omission[]
  osr: number
  n: number
  win: WindowName
  warm: number
  bin: number
  level: number
  seed: number
  gain: number
  leak: number
  alpha: number
  ciGain: number
  noise: number
  sampleNoise: number
  jitter: number
  resNoise: number
  limit: number
  thermal: boolean
  temperature: number
  cs: number
  design: Design
}
export function defaultLoop(): LoopConfig {
  return {
    loop: 'EF2',
    shared: false,
    fs: 16e6,
    bits: 8,
    output: 'nominal',
    quantized: false,
    omit: [],
    osr: 16,
    n: 16384,
    win: 'Hann',
    warm: 512,
    bin: 0,
    level: -3,
    seed: 2099,
    gain: 1,
    leak: 0.01,
    alpha: 0.8,
    ciGain: 1,
    noise: 0.025,
    sampleNoise: 0,
    jitter: 0,
    resNoise: 0,
    limit: 0,
    thermal: false,
    temperature: 27,
    cs: 1000,
    design: designPreset(2),
  }
}
const between = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b
const integer = (v: number, a: number, b: number) => Number.isInteger(v) && between(v, a, b)
export function checkDesign(d: Design) {
  const check = (r: RootPoint[]) =>
    Array.isArray(r) &&
    integer(r.length, 1, 3) &&
    r.every((pt) => pt && between(pt.re, -1.26, 1.26) && between(pt.im, -1.26, 1.26)) &&
    (r.every((pt) => pt.im === 0) ||
      (r.length >= 2 && r[0].re === r[1].re && r[0].im === -r[1].im && (!r[2] || r[2].im === 0)))
  if (!d || !check(d.zeros) || !check(d.poles) || d.zeros.length !== d.poles.length)
    throw Error('需要 1–3 对零极点，非实根需按共轭对排列。')
  return d
}
export function checkLoop(p: LoopConfig) {
  if (
    !p ||
    !architectures.some(([v]) => v === p.loop) ||
    !['nominal', 'calibrated', 'physical'].includes(p.output) ||
    (!p.shared && (p.output !== 'nominal' || p.quantized)) ||
    typeof p.shared !== 'boolean' ||
    typeof p.thermal !== 'boolean' ||
    typeof p.quantized !== 'boolean' ||
    !Array.isArray(p.omit) ||
    p.omit.length > omitKeys.length ||
    new Set(p.omit).size !== p.omit.length ||
    p.omit.some((k) => !omitKeys.includes(k)) ||
    !between(p.fs, 1000, 1e11) ||
    !integer(p.bits, 4, 14) ||
    !lengths.includes(p.n) ||
    !winTypes.includes(p.win) ||
    !oversampling.includes(p.osr) ||
    !integer(p.warm, 0, 65536) ||
    !integer(p.bin, 0, p.n / (2 * p.osr) - 1) ||
    (p.bin !== 0 && p.bin % 2 === 0) ||
    !between(p.level, -100, 3) ||
    !integer(p.seed, 1, 1e8) ||
    !between(p.gain, 0, 2) ||
    !between(p.leak, 0, 1) ||
    !between(p.alpha, 0, 1) ||
    !between(p.ciGain, 0, 2) ||
    ![p.noise, p.sampleNoise, p.resNoise].every((x) => between(x, 0, 20)) ||
    !between(p.jitter, 0, 1e6) ||
    !between(p.limit, 0, 1e5) ||
    !between(p.temperature, -273.15, 1000) ||
    !between(p.cs, 0.01, 1e9)
  )
    throw Error('闭环设计参数无效，请检查位数、OSR、相干频点和噪声设置。')
  checkDesign(p.design)
  return p
}
export function readLoopDesign(text: string): { config: LoopConfig; sar?: SarConfig } {
  if (text.length > 131072) throw Error('设计文件过大。')
  const v = JSON.parse(text, (key, x) => {
    if (['__proto__', 'constructor', 'prototype', 'adcBlock'].includes(key))
      throw Error('设计文件包含无效字段。')
    return x
  })
  if (v?.kind === 'ADC-Studio-NS' && v.version === 1) {
    const config = checkLoop(v.config)
    return { config, sar: config.shared ? checkSar(v.sar) : undefined }
  }
  if (v?.zeros && v?.poles) {
    const design = checkDesign({ zeros: v.zeros, poles: v.poles })
    if (!integer(v.bits, 4, 14) || !oversampling.includes(v.osr))
      throw Error('逐拍验证支持 4–14 bit，OSR 2 至 128。')
    return { config: ntfExperiment(design, v.bits, v.osr, between(v.stim, -40, -0.5) ? v.stim : -6) }
  }
  throw Error('请选择 NS_design.json 或 NTF 设计器导出的 ntf.json。')
}
export function ntfExperiment(design: Design, bits: number, osr: number, level: number): LoopConfig {
  return checkLoop({
    ...defaultLoop(),
    loop: 'Custom',
    bits,
    osr,
    level,
    design,
    noise: 0,
    win: 'Rectangular',
    bin: Math.max(3, 2 * Math.round((16384 * 0.1) / osr) + 1),
  })
}
export function loopArray(p: LoopConfig, shared: SarConfig) {
  if (p.shared) {
    if (!p.omit.length) return buildSar(shared)
    const c = { ...shared }
    for (const k of p.omit) {
      if (k === 'par') c.top = c.bridgePar = 0
      else if (k === 'trim') c.trim = c.trim.map(() => 0)
      else c[k] = 0
    }
    return buildSar(c)
  }
  return buildSar({
    ...defaultSar(),
    ...replaceWeights(p.bits, presetWeights(p.bits, 0)),
    sigma: 0,
    tau: 0,
    fs: p.fs / 1e6,
  })
}
export function loopBin(p: LoopConfig) {
  if (p.bin) return p.bin
  const end = p.n / (2 * p.osr),
    r = widthFor(p.win)
  // Coherent odd bins near 36% of the band. Keep H2 fully in or out,
  // H3 above the band and at least three independent noise bins.
  const goal = 2 * Math.round((0.36 * end - 1) / 2) + 1
  for (let k = Math.max(2 * r + 1, goal); k + r <= end; k += 2) {
    if (2 * k - r > end) return k
    if (2 * k + r <= end && 3 * k - r > end && end >= 2 * (2 * r + 1) + 3) return k
  }
  // The 16-bin / BH7 combination cannot fit even a single tone plus
  // three noise bins. Retain a valid excitation and report the reason.
  return end / 2 + 1
}
export function nearestBin(x: number, n: number, osr: number) {
  return clamp(2 * Math.round((x - 1) / 2) + 1, 1, n / (2 * osr) - 1)
}
function factor(g: number, order: number) {
  if (order === 3) return [1, -3 * g, 3 * g * g, -g * g * g]
  if (order === 2) return [1, -2 * g, g * g]
  return order ? [1, -g] : [1]
}
// d = z^-1. u = x + F_EF, v = u + F_CIFF, q = yDAC - v.
// e = u - yDAC = -q / (1 + C).  NTF = (1 - H_EF) / (1 + C).
export function loopTransfer(p: LoopConfig) {
  const a = 1 - p.leak
  const ciOrder = p.loop === 'CIFF2' ? 2 : p.loop === 'CIFF' || p.loop === 'Hybrid' ? 1 : 0
  const ciGain = p.loop === 'Hybrid' ? p.ciGain : p.gain
  const g = p.gain * a * (p.loop === 'Passive' ? p.alpha : 1)
  const custom = p.loop === 'Custom'
  const order =
    p.loop === 'EF3' ? 3 : p.loop === 'EF2' ? 2 : ['EF1', 'Passive', 'Hybrid'].includes(p.loop) ? 1 : 0
  const B = custom ? poly(p.design.zeros) : factor(g, order)
  const A = custom ? poly(p.design.poles) : [1]
  // The CIFF taps correspond to C=G*d/(1-a*d) or 2G*d/(1-a*d)+G²*d²/(1-a*d)².
  const numerator = ciOrder ? (p.loop === 'Hybrid' ? [1, -g - a, g * a] : factor(a, ciOrder)) : B
  const denominator = ciOrder ? factor(a - ciGain, ciOrder) : A
  const poles = custom
    ? Math.max(...p.design.poles.map((v) => Math.hypot(v.re, v.im)))
    : ciOrder
      ? Math.abs(a - ciGain)
      : 0
  return { a, B, A, numerator, denominator, ciOrder, ciGain, poles }
}
export type LoopTransfer = ReturnType<typeof loopTransfer>
// Squared magnitude of a real polynomial in z^-1. Horner evaluation avoids
// subtracting nearly equal powers when the DC zero is repeated.
function mag2(y: number[], x: number, z: number) {
  let r = 0,
    i = 0
  for (let j = y.length - 1; j >= 0; j--) {
    const prev = r
    r = r * x - i * z + y[j]
    i = prev * z + i * x
  }
  return r * r + i * i
}
export function loopPower(t: LoopTransfer, f: number) {
  const w = tau * f,
    x = Math.cos(w),
    z = -Math.sin(w)
  return mag2(t.numerator, x, z) / Math.max(1e-32, mag2(t.denominator, x, z))
}
export function loopTheory(p: LoopConfig, bits: number, enbw = 1) {
  const t = loopTransfer(p)
  const steps = 4096
  let energy = 0,
    peak = 0
  for (let k = 0; k <= steps; k++) {
    peak = Math.max(peak, loopPower(t, k / (2 * steps)))
    if (k < steps) energy += loopPower(t, (k + 0.5) / (2 * steps * p.osr))
  }
  const lsb = 2 / 2 ** bits
  const variance = energy / (12 * p.osr * steps)
  // Relative to the RMS power of a full-scale sine. DC is removed in the FFT.
  const expected = Float64Array.from({ length: p.n / 2 + 1 }, (_, k) => {
    const scale = k === p.n / 2 ? 2 : 4
    return k ? dbp((loopPower(t, k / p.n) * scale * lsb * lsb * enbw) / (12 * p.n)) : -300
  })
  return {
    t,
    peak: Math.sqrt(peak),
    expected,
    noise: Math.sqrt(variance),
    sqnr: p.level + dbp(0.5 / (variance * lsb * lsb)),
  }
}
// Different deterministic streams for sampling, jitter, residue and per-bit
// comparisons. Random access permits exact replay of a single conversion.
function mix(n: number) {
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d)
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b)
  return n ^ (n >>> 16) || 1
}
function comparison(p: LoopConfig, i: number) {
  if (!p.noise) return
  const draw = normal(mix(Math.imul(p.seed, 0x9e3779b1) + i))
  return () => draw() * p.noise
}
export function ktc(p: LoopConfig, a: Network) {
  return (Math.sqrt((1.380649e-23 * (p.temperature + 273.15)) / (p.cs * 1e-15)) * a.M) / a.c.vref
}
export function simulateLoop(p: LoopConfig, shared: SarConfig) {
  checkLoop(p)
  const a = loopArray(p, shared),
    { c, M } = a
  const t = loopTransfer(p)
  if (t.poles >= 1) throw Error('线性闭环极点位于单位圆上或圆外。请降低积分增益、减小泄漏或调整 NTF。')
  if (p.output === 'calibrated' && (!p.shared || c.fit !== 'manual'))
    throw Error('请先在「数字校准」中转入手动微调，或改用标称位权。')
  const { n, osr } = p
  const bin = loopBin(p),
    fs = c.fs * 1e6,
    fin = (fs * bin) / n
  const input = new Float64Array(n),
    dac = new Float64Array(n),
    residue = new Float64Array(n),
    ef = new Float64Array(n),
    ci = new Float64Array(n),
    masks = new Uint32Array(n),
    flags = new Uint8Array(n),
    samples = new Float64Array(n),
    firstState = new Float64Array(n),
    secondState = new Float64Array(n),
    stored = new Float64Array(n)
  const { A, B, a: retention, ciOrder, ciGain } = t
  const history = new Float64Array(3),
    past = new Float64Array(3)
  const sigma = Math.hypot(p.sampleNoise, p.thermal ? ktc(p, a) : 0)
  const read = normal(mix(p.seed + 397)),
    clock = normal(mix(p.seed + 9421)),
    store = normal(mix(p.seed + 703))
  const amplitude = (M * amp(p.level)) / 2
  let s1 = 0,
    s2 = 0,
    clips = 0,
    limited = 0,
    startup = 0,
    rail = 0,
    peak = 0,
    power = 0
  let hit = false
  function bound(x: number) {
    if (p.limit && Math.abs(x) > p.limit) {
      hit = true
      return Math.sign(x) * p.limit
    }
    if (!Number.isFinite(x) || Math.abs(x) > 32 * M)
      throw Error('反馈或积分状态超过 32 倍满量程，已中止本次仿真。请降低幅度或增益。')
    return x
  }
  for (let i = -p.warm; i < n; i++) {
    hit = false
    const theta = tau * ((bin * i) / n + (p.jitter ? clock() * p.jitter * 1e-12 * fin : 0))
    const x = M / 2 + amplitude * Math.sin(theta) + (sigma ? read() * sigma : 0)
    let f = 0
    for (let k = 1; k < B.length; k++) f += ((A[k] ?? 0) - B[k]) * history[k - 1] - (A[k] ?? 0) * past[k - 1]
    f = bound(f)
    const h = bound(ciOrder === 2 ? 2 * ciGain * s1 + ciGain * ciGain * s2 : ciOrder ? ciGain * s1 : 0)
    const u = x + f,
      v = u + h
    const decision = convertSar(a, v, undefined, comparison(p, i))
    // The quantizer output is the settled retained DAC plus half a target LSB.
    // Neither comparator noise nor digital correction enters the stored residue.
    const analog = decision.dac + 0.5
    const e = u - analog + (p.resNoise && p.loop !== 'SAR' ? store() * p.resNoise : 0)
    const raw =
      p.output === 'physical'
        ? decision.dac
        : p.output === 'calibrated'
          ? reconstruct(decision.mask, c.correction)
          : decision.word
    const w = p.quantized ? Math.round(raw) : raw
    const clipped = v < 0 || v >= M
    const old1 = s1,
      old2 = s2
    if (ciOrder === 2) s2 = bound(retention * s2 + s1)
    if (ciOrder) s1 = bound(retention * s1 + e)
    if (B.length > 1) {
      for (let j = B.length - 2; j > 0; j--) {
        history[j] = history[j - 1]
        past[j] = past[j - 1]
      }
      history[0] = e
      past[0] = f
    }
    if (i < 0) {
      if (hit || clipped) startup++
      continue
    }
    const saturated = w < 0 || w > M - 1
    clips += Number(clipped)
    limited += Number(hit)
    rail += Number(saturated)
    flags[i] = Number(clipped) + 2 * Number(hit) + 4 * Number(saturated)
    masks[i] = decision.mask
    samples[i] = (2 * (clamp(w, 0, M - 1) + 0.5)) / M - 1
    input[i] = x
    ef[i] = f
    ci[i] = h
    firstState[i] = old1
    secondState[i] = old2
    dac[i] = analog
    residue[i] = v - analog
    stored[i] = e
    power += residue[i] * residue[i]
    peak = Math.max(peak, Math.abs(f + h))
  }
  const source: Source = {
    name: 'NS_' + p.loop + '_' + c.bits + 'b_OSR' + p.osr + '.csv',
    samples,
    bits: p.quantized || (p.output === 'nominal' && c.weights.every(Number.isInteger)) ? c.bits : undefined,
    note: 'NS-SAR 逐拍闭环模拟 · ' + c.bits + ' bit · ' + a.n + ' 拍 · ' + p.output + ' · 码中心归一化',
    params: { ...defaults, n, osr, fs, win: p.win, search: 'manual', fin },
  }
  return {
    source,
    bin,
    fin,
    input,
    ef,
    ci,
    residue,
    stored,
    dac,
    firstState,
    secondState,
    masks,
    flags,
    clips,
    limited,
    rail,
    peak,
    startup,
    sigma,
    rms: Math.sqrt(power / n),
  }
}
export type LoopRun = ReturnType<typeof simulateLoop>
export function replay(p: LoopConfig, a: Network, r: LoopRun, index: number) {
  const rows: Step[] = []
  const v = r.input[index] + r.ef[index] + r.ci[index]
  convertSar(a, v, rows, comparison(p, index))
  return rows.map((row, k) => ({ ...row, margin: v + a.c.offset + row.noise - row.settled - a.shift[k] }))
}
export type ScanMode = 'architecture' | 'level' | 'gain' | 'osr' | 'ablation' | 'grid' | 'repeat'
export const gains = Array.from({ length: 11 }, (_, i) => (60 + 4 * i) / 100)
export const leaks = Array.from({ length: 9 }, (_, i) => (8 - i) / 40)
export type ScanPoint = { name: string; p: LoopConfig }
export function scanPoints(p: LoopConfig, mode: ScanMode): ScanPoint[] {
  const point = (name: string, x: Partial<LoopConfig>) => ({ name, p: { ...p, ...x } })
  if (mode === 'grid')
    return leaks.flatMap((leak) => gains.map((gain) => point(gain + ' / ' + leak, { gain, leak })))
  if (mode === 'architecture') return architectures.map(([loop, name]) => point(name, { loop }))
  if (mode === 'osr') return oversampling.map((osr) => point(osr + '×', { osr, bin: 0 }))
  if (mode === 'repeat')
    return Array.from({ length: 32 }, (_, i) => {
      const seed = ((p.seed - 1 + i) % 1e8) + 1
      return point('种子 ' + seed, { seed })
    })
  if (mode === 'ablation')
    return [
      point('当前设置', {}),
      point('关闭比较噪声', { noise: 0 }),
      point('关闭采样噪声', { sampleNoise: 0, thermal: false }),
      point('关闭时钟抖动', { jitter: 0 }),
      point('关闭残差噪声', { resNoise: 0 }),
      point('关闭泄漏', { leak: 0 }),
      point('关闭限幅', { limit: 0 }),
      ...(p.shared
        ? omitKeys
            .filter((k) => !p.omit.includes(k))
            .map((k) => point('关闭' + omissions[k], { omit: [...p.omit, k] }))
        : []),
    ]
  if (mode === 'level')
    return [-60, -48, -36, -24, -18, -12, -9, -6, -4, -3, -2, -1, -0.5, -0.25, 0, 0.5].map((level) =>
      point(level + ' dBFS', { level }),
    )
  return Array.from({ length: 17 }, (_, i) => {
    const gain = +(0.6 + i * 0.05).toFixed(2)
    return point('G = ' + gain, { gain })
  })
}
export function measureLoop(point: ScanPoint, sar: SarConfig) {
  try {
    const r = simulateLoop(point.p, sar)
    const a = analyze(r.source, r.source.params)
    const error =
      a.reason ||
      (point.p.shared && sar.time * sar.weights.length > 1000 / sar.fs
        ? '时序不可行'
        : r.clips || r.limited || r.rail
          ? '越界或限幅'
          : !Number.isFinite(a.sndr)
            ? '无法分辨'
            : '')
    return {
      name: point.name,
      bin: r.bin,
      fin: r.fin,
      sndr: a.sndr,
      enob: a.enob,
      sfdr: a.sfdr,
      peak: r.peak,
      clips: r.clips,
      limited: r.limited,
      rail: r.rail,
      error,
    }
  } catch (e) {
    return { name: point.name, error: (e as Error).message }
  }
}
export type ScanRow = ReturnType<typeof measureLoop>
export type Baseline = 'sar' | 'quiet' | 'nominal' | 'source'
// A record is only compared with the model on the same frequency grid.
// Identify its own strongest in-band tone before attributing a delta to it.
export function matchRecord(r: LoopRun, current: Analysis) {
  const p = r.source.params
  const { start, fs } = current.p
  if (Math.abs(fs / p.fs - 1) > 1e-7) throw Error('采样频率不一致。请将设计采样率调到当前码流的采样率。')
  if (current.source.samples.length - start < p.n)
    throw Error('当前码流剩余样本不足。请降低分析点数或调整 FFT 起始点。')
  const t = current.source.times
  if (t)
    for (let i = start + 1; i < start + p.n; i++) {
      if (Math.abs((t[i] - t[i - 1]) * fs - 1) > 0.005)
        throw Error('当前码流未等间隔取样，请按固定采样率重新取样。')
    }
  const ref = analyze(current.source, { ...p, start, search: 'band', fin: undefined })
  if (ref.reason) throw Error(ref.reason)
  if (Math.abs(ref.tones[0].freq - r.fin) > 0.45 * ref.df)
    throw Error('带内主峰与仿真频率相差超过 0.45 个频点。请核对输入频点和测试激励。')
  return ref
}
export function runExperiment(p: LoopConfig, sar: SarConfig, compare: Baseline) {
  const run = simulateLoop(p, sar)
  const reference =
    compare === 'source'
      ? undefined
      : simulateLoop(
          compare === 'quiet'
            ? { ...p, thermal: false, sampleNoise: 0, noise: 0, jitter: 0, resNoise: 0 }
            : compare === 'nominal'
              ? { ...p, output: 'nominal' }
              : { ...p, loop: 'SAR' },
          sar,
        ).source
  return { run, reference }
}
export type Experiment = ReturnType<typeof runExperiment>

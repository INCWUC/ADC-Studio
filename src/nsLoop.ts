import * as engine from '../_build/adc-kernel.mjs'
import { analyze, clamp, defaults, winTypes, type Analysis, type WindowName, type Source } from './dsp'
import { type RootPoint } from './models'
import {
  buildSar,
  checkSar,
  defaultSar,
  presetWeights,
  replaceWeights,
  type Network,
  type SarConfig,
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
  const { architecture, ...p } = engine.loopDefaults()
  return { ...p, loop: architecture as Architecture, design: designPreset(2) }
}
const nativeLoop = (p: LoopConfig) => ({ ...p, architecture: p.loop })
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
export const loopBin = (p: LoopConfig) => engine.loopBin(nativeLoop(p))
export function nearestBin(x: number, n: number, osr: number) {
  return clamp(2 * Math.round((x - 1) / 2) + 1, 1, n / (2 * osr) - 1)
}
function transferView({ ef_num: B, ef_den: A, ...t }: ReturnType<typeof engine.loopTransfer>) {
  return { ...t, B, A }
}
export const loopTransfer = (p: LoopConfig) => transferView(engine.loopTransfer(nativeLoop(p)))
export type LoopTransfer = ReturnType<typeof loopTransfer>
export const loopPower = (t: LoopTransfer, f: number) => engine.loopPower(t.numerator, t.denominator, f)
export function loopTheory(p: LoopConfig, bits: number, enbw = 1) {
  const result = engine.loopTheory(nativeLoop(p), bits, enbw)
  if (!result) throw Error('闭环传递函数参数无效。')
  return { ...result, t: transferView(result.t) }
}
export const ktc = (p: LoopConfig, a: Network) => engine.ktc(nativeLoop(p), a)
export function simulateLoop(p: LoopConfig, shared: SarConfig) {
  checkLoop(p)
  const a = loopArray(p, shared),
    c = a.c
  const { samples, ...run } = engine.simulateLoop(nativeLoop(p), a)
  const { n, osr } = p,
    fs = c.fs * 1e6,
    fin = run.fin
  const source: Source = {
    name: 'NS_' + p.loop + '_' + c.bits + 'b_OSR' + p.osr + '.csv',
    samples,
    bits: p.quantized || (p.output === 'nominal' && c.weights.every(Number.isInteger)) ? c.bits : undefined,
    note: 'NS-SAR 逐拍闭环模拟 · ' + c.bits + ' bit · ' + a.n + ' 拍 · ' + p.output + ' · 码中心归一化',
    params: { ...defaults, n, osr, fs, win: p.win, search: 'manual', fin },
  }
  return { source, ...run }
}
export type LoopRun = ReturnType<typeof simulateLoop>
export function replay(p: LoopConfig, a: Network, r: LoopRun, index: number) {
  const v = r.input[index] + r.ef[index] + r.ci[index]
  return engine
    .replay(nativeLoop(p), a, index, v)
    .map((row, k) => ({ ...row, margin: v + a.c.offset + row.noise - row.settled - a.shift[k] }))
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

import * as engine from '../_build/adc-kernel.mjs'
import { analyze, defaults, type Analysis, type WindowName, type Source } from './dsp'
import { type RootPoint } from './models'
import { buildSar, checkSar, type Network, type SarConfig } from './sarCore'

export type Architecture = 'SAR' | 'EF1' | 'EF2' | 'EF3' | 'Passive' | 'CIFF' | 'CIFF2' | 'Hybrid' | 'Custom'
export const architectures: [Architecture, string][] = engine.loopTypes().map((k) => [k, engine.loopLabel(k)])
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
export type Omission = 'sigma' | 'trim' | 'par' | 'offset' | 'tau'
export const omitKeys = engine.omissionNames()
export const omissions = Object.fromEntries(omitKeys.map((k) => [k, engine.omissionLabel(k)])) as Record<
  Omission,
  string
>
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
export const nativeLoop = (p: LoopConfig) => ({ ...p, architecture: p.loop })
const between = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b
const integer = (v: number, a: number, b: number) => Number.isInteger(v) && between(v, a, b)
// Check the untyped JSON structure before calling the numerical domain validators.
export function checkDesign(d: Design) {
  const roots = (v: RootPoint[]) =>
    Array.isArray(v) && v.every((pt) => pt && Number.isFinite(pt.re) && Number.isFinite(pt.im))
  if (!d || !roots(d.zeros) || !roots(d.poles) || !engine.validRoots(d))
    throw Error('需要 1–3 对零极点，非实根需按共轭对排列。')
  return d
}
export function checkLoop(p: LoopConfig) {
  const invalid = '闭环设计参数无效，请检查位数、OSR、相干频点和噪声设置。'
  if (
    !p ||
    ![p.shared, p.thermal, p.quantized].every((x) => typeof x === 'boolean') ||
    !Array.isArray(p.omit) ||
    !engine.omissionsValid(p.omit) ||
    ![p.bits, p.n, p.osr, p.warm, p.bin, p.seed].every(Number.isInteger) ||
    ![
      p.fs,
      p.level,
      p.gain,
      p.leak,
      p.alpha,
      p.ciGain,
      p.noise,
      p.sampleNoise,
      p.resNoise,
      p.jitter,
      p.limit,
      p.temperature,
      p.cs,
    ].every(Number.isFinite)
  )
    throw Error(invalid)
  checkDesign(p.design)
  if (!engine.validLoop(nativeLoop(p))) throw Error(invalid)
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
  return buildSar(engine.arrayConfig(nativeLoop(p), shared))
}
export const loopBin = (p: LoopConfig) => engine.loopBin(nativeLoop(p))
export const nearestBin = engine.nearestBin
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
export const gains = engine.loopGains(),
  leaks = engine.loopLeaks()
export type ScanPoint = { name: string; p: LoopConfig }
export function uiLoop({ architecture, ...values }: ReturnType<typeof engine.loopDefaults>): LoopConfig {
  return { ...values, loop: architecture as Architecture }
}
export function scanPoints(p: LoopConfig, mode: ScanMode): ScanPoint[] {
  return engine.scanPoints(nativeLoop(p), mode).map(({ name, p }) => ({ name, p: uiLoop(p) }))
}
export function measureLoop(point: ScanPoint, sar: SarConfig): ScanRow {
  try {
    return { name: point.name, ...engine.measureLoop(nativeLoop(checkLoop(point.p)), sar) }
  } catch (e) {
    return { name: point.name, error: (e as Error).message }
  }
}
type Measured = ReturnType<typeof engine.measureLoop>
type Failed = { error: string } & { [K in Exclude<keyof Measured, 'error'>]?: undefined }
export type ScanRow = { name: string } & (Measured | Failed)
export type Baseline = 'sar' | 'quiet' | 'nominal' | 'source'
// A record is only compared with the model on the same frequency grid.
// Identify its own strongest in-band tone before attributing a delta to it.
export function matchRecord(r: LoopRun, current: Analysis) {
  const p = r.source.params
  const { start, fs } = current.p
  const issue = engine.alignmentIssue(
    fs,
    p.fs,
    current.source.samples.length,
    start,
    p.n,
    current.source.times ?? new Float64Array(),
  )
  if (issue) throw Error(issue)
  const ref = analyze(current.source, { ...p, start, search: 'band', fin: undefined })
  if (ref.reason) throw Error(ref.reason)
  if (Math.abs(ref.tones[0].freq - r.fin) > 0.45 * ref.df)
    throw Error('带内主峰与仿真频率相差超过 0.45 个频点。请核对输入频点和测试激励。')
  return ref
}
export function runExperiment(p: LoopConfig, sar: SarConfig, compare: Baseline) {
  const run = simulateLoop(p, sar)
  const baseline = engine.scanBaseline(nativeLoop(p), compare)
  const reference = baseline ? simulateLoop(uiLoop(baseline), sar).source : undefined
  return { run, reference }
}
export type Experiment = ReturnType<typeof runExperiment>

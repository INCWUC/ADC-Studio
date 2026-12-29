import * as kernel from '../_build/adc-kernel.mjs'
import { defaults, type Source } from './dsp'

export const { adcFom, settling, budget, switchTrace, basicSar: sar } = kernel
export function coherent(fs: number, n: number, target: number) {
  const result = kernel.coherent(fs, n, target)
  if (!result) throw Error('相干采样参数无效')
  return result
}
export function histogram(samples: Float64Array, bits: number) {
  const count = kernel.histogram(samples, bits)
  if (!count) throw Error('静态分析支持 1 到 16 位。')
  return count
}
export function staticDNL(counts: Float64Array) {
  const result = kernel.staticDNL(counts)
  if (!result) throw Error('内部码不能为空')
  return result
}
export type CapModel = 'binary' | 'split' | 'thermo'
export function capArray(
  bits: number,
  cu: number,
  sigma: number,
  parasitic: number,
  topology: CapModel,
  seed: number,
  adjust?: { label: string; percent: number },
) {
  const array = kernel.capArray(
    bits,
    cu,
    sigma,
    parasitic,
    topology,
    seed,
    adjust?.label ?? '',
    adjust?.percent ?? 0,
  )
  if (!array) throw Error('请检查 CDAC 参数')
  const { physical, topN, lsb, transfer, step, inl, dnl, sum, total, dmy, bridge } = array
  const parts = physical.map((C, i) => ({
    label: i < topN ? 'B' + i : 'T' + (i - topN),
    C,
    node: i < lsb ? 'lo' : 'top',
  }))
  const net = [
    'simulator lang=spectre',
    '// Capacitive DAC core. Externally drive bottom-plate pins B/T.',
    'subckt adc_cdac (top ' + parts.map((p) => p.label).join(' ') + ' vss)',
    ...parts.map(
      (p) => 'C' + p.label + ' (' + p.node + ' ' + p.label + ') capacitor c=' + p.C.toPrecision(10) + 'f',
    ),
    'Cd (' + (lsb ? 'lo' : 'top') + ' vss) capacitor c=' + dmy.toPrecision(10) + 'f',
    ...(lsb ? ['Cbridge (top lo) capacitor c=' + bridge.toPrecision(10) + 'f'] : []),
    ...(parasitic
      ? [
          'Cp (top vss) capacitor c=' + parasitic + 'f',
          ...(lsb ? ['Cpl (lo vss) capacitor c=' + parasitic + 'f'] : []),
        ]
      : []),
    'ends adc_cdac',
  ].join('\n')
  return { parts, transfer, step, inl, dnl, sum, total, dmy, bridge, net }
}

// A static CDAC-transfer stress test. No comparator noise or timing errors.
export function cdacStream(t: Float64Array, bits: number): Source {
  const n = 8192
  const samples = kernel.cdacStream(t, bits)
  if (!samples) throw Error('CDAC 转移特性长度不符')
  return {
    samples,
    bits,
    name: 'CDAC_' + bits + 'bit.csv',
    params: { ...defaults, n, win: 'Rectangular' },
    note: 'CDAC 静态传输模拟，10 MS/s 相干单音',
  }
}

export function centroid(bits: number) {
  const layout = kernel.centroid(bits)
  if (!layout) throw Error('阵列尺寸无效')
  return layout
}
export type Loop = 'SAR' | 'EF1' | 'EF2' | 'EF3' | 'CIFF' | 'Passive'
export type Sim = {
  loop: Loop
  bits: number
  osr: number
  fs: number
  level: number
  gain: number
  leak: number
  noise: number
  cap: number
  alpha: number
  seed: number
}
export const simDefault: Sim = {
  loop: 'EF1',
  bits: 8,
  osr: 16,
  fs: 16e6,
  level: -3,
  gain: 1,
  leak: 0.01,
  noise: 0.025,
  cap: 0,
  alpha: 0.8,
  seed: 2099,
}
export const loops: [Loop, string][] = [
  ['SAR', '普通 SAR'],
  ['EF1', '一阶 EF'],
  ['EF2', '二阶 EF'],
  ['EF3', '三阶 EF'],
  ['CIFF', '一阶 CIFF'],
  ['Passive', '无源一阶 · 等效模型'],
]
export function simulate(
  p: Sim,
  N = 16384,
): { source: Source; residual: Float64Array; state: Float64Array; clips: number; bin: number } {
  const result = kernel.simulate({ ...p, architecture: p.loop }, N)
  if (!result) throw Error('仿真参数超出范围。')
  const { signal, residual, state, clips, bin } = result
  const source: Source = {
    samples: signal,
    bits: p.bits,
    name: p.loop + '_' + p.bits + 'bit_OSR' + p.osr + '.csv',
    params: { ...defaults, n: N, fs: p.fs, osr: p.osr, win: 'Rectangular' },
    note: '离散时间逐位量化模型，非实测数据',
  }
  return { source, residual, state, clips, bin }
}

// Error feedback from a user-designed monic NTF B(z)/A(z).
// r = x + feedback - y, feedback = ((A - B) / A) r.
export function closedLoopNTF(A: number[], B: number[], bits: number, osr: number, level: number, N = 16384) {
  const result = kernel.closedLoop(A, B, bits, osr, level, N)
  if (!result) return null
  const { samples, clipped, peak } = result
  const source: Source = {
    name: 'NTF_EF_' + (A.length - 1) + 'ord_' + bits + 'bit.csv',
    params: { ...defaults, n: N, win: 'Rectangular', osr, fs: 16e6 },
    samples,
    bits,
    note: '自定义 NTF 的误差反馈量化器 · 理想模型',
  }
  return { source, clipped, peak }
}

export type RootPoint = { re: number; im: number }
export const { poly, ntfPower, ntfResponse } = kernel

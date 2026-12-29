import * as kernel from '../_build/adc-kernel.mjs'
import { clamp, dbp, tau, amp, normal, defaults, type Source } from './dsp'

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
  const signal = new Float64Array(N),
    residual = new Float64Array(N),
    state = new Float64Array(N)
  const bin = Math.max(3, Math.round((0.2 * N) / 2 / p.osr) * 2 + 1),
    rng = normal(p.seed)
  const level = amp(p.level),
    codes = 2 ** p.bits,
    lsb = 2 / codes
  const errors = Array.from({ length: p.bits }, (_, i) => 2 ** i + (p.cap / 100) * Math.sqrt(2 ** i) * rng())
  const ref = 1 + errors.reduce((x, y) => x + y, 0)
  let s = 0,
    r1 = 0,
    r2 = 0,
    r3 = 0,
    clips = 0
  const g = p.gain * (1 - p.leak)
  for (let i = -256; i < N; i++) {
    const x = level * Math.sin((tau * bin * i) / N),
      comparator = p.noise * lsb * rng()
    let fb = 0
    if (p.loop === 'EF1') fb = g * r1
    if (p.loop === 'EF2') fb = 2 * g * r1 - g * g * r2
    if (p.loop === 'EF3') fb = 3 * g * r1 - 3 * g * g * r2 + g * g * g * r3
    if (p.loop === 'CIFF') fb = p.gain * s
    if (p.loop === 'Passive') fb = p.gain * p.alpha * r1
    fb = clamp(fb, -32, 32) // Emergency bound after runaway overload, never valid for performance claims.
    const v = x + fb + comparator
    // Binary search using actual DAC trial weights. Report the nominal code.
    let code = 0,
      dac = 0
    for (let b = p.bits - 1; b >= 0; b--) {
      if (v >= (2 * (dac + errors[b])) / ref - 1) {
        dac += errors[b]
        code += 1 << b
      }
    }
    const y = (code + 0.5) * lsb - 1,
      analog = ((dac + 0.5) * 2) / ref - 1
    const residue = x + fb - analog
    if (p.loop === 'CIFF') s = (1 - p.leak) * s + x - analog
    r3 = r2
    r2 = r1
    r1 = (p.loop === 'Passive' ? 1 - p.leak : 1) * residue
    if (i >= 0) {
      signal[i] = y
      residual[i] = residue / lsb
      state[i] = fb / lsb
      if (v >= 1 || v < -1) clips++
    }
  }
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
  const lsb = 2 / 2 ** bits,
    M = Math.max(3, 2 * Math.round((N * 0.1) / osr) + 1)
  const samples = new Float64Array(N),
    lastR = new Float64Array(A.length),
    lastF = new Float64Array(A.length)
  let clipped = 0,
    peak = 0
  for (let i = -512; i < N; i++) {
    const x = amp(level) * Math.sin((tau * M * i) / N)
    let f = 0
    for (let k = 1; k < A.length; k++) f += (A[k] - B[k]) * lastR[k] - A[k] * lastF[k]
    const v = x + f
    if (!Number.isFinite(v) || Math.abs(v) > 32) return null
    const q = (clamp(Math.floor((v + 1) / lsb), 0, 2 ** bits - 1) + 0.5) * lsb - 1
    for (let k = A.length - 1; k > 1; k--) {
      lastF[k] = lastF[k - 1]
      lastR[k] = lastR[k - 1]
    }
    lastF[1] = f
    lastR[1] = v - q
    if (i >= 0) {
      samples[i] = q
      peak = Math.max(peak, Math.abs(f) / lsb)
      if (Math.abs(v) >= 1) clipped++
    }
  }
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
export function poly(roots: RootPoint[]) {
  let co = [{ re: 1, im: 0 }]
  for (const { re, im } of roots) {
    const out = co.map((c) => ({ ...c })).concat([{ re: 0, im: 0 }])
    co.forEach((c, i) => {
      out[i + 1].re -= c.re * re - c.im * im
      out[i + 1].im -= c.re * im + c.im * re
    })
    co = out
  }
  return co.map((c) => c.re)
}
export function ntfPower(z: RootPoint[], p: RootPoint[], f: number) {
  const x = Math.cos(tau * f),
    y = Math.sin(tau * f)
  const product = (r: RootPoint[]) => r.reduce((a, b) => a * ((x - b.re) ** 2 + (y - b.im) ** 2), 1)
  return product(z) / Math.max(1e-26, product(p))
}
export function ntfResponse(z: RootPoint[], p: RootPoint[], osr: number, bits: number) {
  const n = 4096
  const mag = new Float64Array(n + 1),
    phase = new Float64Array(n + 1)
  let energy = 0,
    peak = 0
  for (let i = 0; i <= n; i++) {
    const f = (i * 0.5) / n,
      val = ntfPower(z, p, f)
    mag[i] = Math.max(-160, dbp(val))
    peak = Math.max(peak, Math.sqrt(val))
    const phaseOf = (pt: RootPoint) =>
      Math.atan2(
        pt.re * Math.sin(tau * f) - pt.im * Math.cos(tau * f),
        1 - pt.re * Math.cos(tau * f) - pt.im * Math.sin(tau * f),
      )
    const a = z.reduce((a, x) => a + phaseOf(x), 0) - p.reduce((a, x) => a + phaseOf(x), 0)
    phase[i] = (Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI
    if (i < n) energy += ntfPower(z, p, ((i + 0.5) * 0.5) / n / osr) / (n * osr)
  }
  const noise = Math.sqrt(energy / 12) * (2 / 2 ** bits)
  return { mag, phase, peak, noise, sqnr: dbp(0.5 / (noise * noise)), num: poly(z), den: poly(p) }
}

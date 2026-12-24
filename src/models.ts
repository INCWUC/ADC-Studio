import { clamp, dbp, tau, amp, normal, defaults, type Source } from './dsp'

export function coherent(fs: number, n: number, target: number) {
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)
  const limit = Math.ceil(n / 2) - 1
  const center = clamp((target * n) / fs, 1, limit),
    mid = Math.round(center)
  const trial: number[] = []
  for (let d = 0; d <= limit && trial.length < 7; d++) {
    if (mid + d <= limit && gcd(mid + d, n) === 1) trial.push(mid + d)
    if (d && mid - d >= 1 && gcd(mid - d, n) === 1) trial.push(mid - d)
  }
  trial.sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || b - a)
  const m = trial[0]
  return {
    m,
    fin: (fs * m) / n,
    time: n / fs,
    df: fs / n,
    neighbors: trial.slice(0, 5).sort((a, b) => a - b),
  }
}
export function adcFom(sndr: number, bw: number, power: number) {
  const bits = (sndr - 1.76) / 6.02
  return { bits, schreier: sndr + 10 * Math.log10(bw / power), walden: (power * 1e15) / (2 * bw * 2 ** bits) }
}
export function budget(enob: number, fspp: number, bw: number, osr: number, temp: number, freq: number) {
  const target = 6.02 * enob + 1.76
  const rms = fspp / (2 * Math.SQRT2)
  const e = rms * amp(-target)
  return {
    target,
    e,
    fs: 2 * bw * osr,
    jitter: amp(-target) / (tau * freq),
    kT: 1.380649e-23 * (temp + 273.15),
  }
}
// A full-scale first-order exponential step must decay to at most 1/2 LSB.
// Allocation is the total fraction of each conversion cycle reserved for DAC settling.
export function settling(fs: number, bits: number, allocation: number) {
  const duration = allocation / (fs * bits)
  const tauMax = duration / ((bits + 1) * Math.LN2)
  return { duration, tauMax, bandwidth: 1 / (tau * tauMax) }
}
export function histogram(samples: Float64Array, bits: number) {
  const n = 2 ** bits,
    counts = new Float64Array(n)
  for (let v of samples) counts[clamp(Math.floor(((1 + v) * n) / 2), 0, n - 1)]++
  return counts
}
export function staticDNL(counts: Float64Array) {
  // Interior codes only. INL is evaluated at code transitions.
  const size = counts.length - 2
  let total = 0
  for (let i = 1; i <= size; i++) total += counts[i]
  const mean = total / size,
    dnl = new Float64Array(size),
    inl = new Float64Array(size + 1)
  let missing = 0
  for (let i = 0; i < size; i++) {
    dnl[i] = mean ? counts[i + 1] / mean - 1 : 0
    inl[i + 1] = inl[i] + dnl[i]
    if (!counts[i + 1]) missing++
  }
  return { dnl, inl, mean, missing }
}
export function sar(bits: number, value: number) {
  const size = 2 ** bits
  let code = 0
  return Array.from({ length: bits }, (_, i) => {
    const trial = code + 2 ** (bits - 1 - i)
    const keep = trial / size <= value
    if (keep) code = trial
    return { trial, code, keep, dac: trial / size, error: value - trial / size }
  })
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
  const rng = normal(seed),
    n = 2 ** bits,
    lsb = topology === 'split' ? Math.floor(bits / 2) : 0
  // A group of m statistically independent unit capacitors has sigma proportional to sqrt(m).
  const sim = (m: number) => cu * Math.max(m * 0.01, m + (Math.sqrt(m) * rng() * sigma) / 100)
  const nominal = Array.from({ length: bits }, (_, k) => 2 ** (k >= lsb ? k - lsb : k))
  const caps = nominal.map(sim),
    dmy = sim(1),
    bridge = lsb ? sim(2 ** lsb / (2 ** lsb - 1)) : 0
  const trim = topology === 'thermo' ? Math.min(3, bits - 1) : 0
  const unary = Array.from({ length: 2 ** trim - 1 }, () => sim(2 ** (bits - trim)))
  if (adjust) {
    const target = adjust.label.startsWith('B') ? caps : unary
    const k = Number(adjust.label.slice(1))
    if (target[k]) target[k] *= 1 + adjust.percent / 100
  }
  const lowTotal = lsb ? caps.slice(0, lsb).reduce((a, b) => a + b, 0) + dmy + parasitic : 0
  const alpha = lsb ? bridge / (bridge + lowTotal) : 1
  const weight = caps.map((c, i) => (i < lsb ? c * alpha : c))
  const topN = bits - trim
  const physical = caps.slice(0, topN).concat(unary)
  const sum = physical.reduce((a, b) => a + b, 0) + bridge + dmy
  const total = (lsb ? lowTotal * alpha : dmy) + physical.slice(lsb).reduce((a, b) => a + b, 0) + parasitic
  const transfer = Float64Array.from({ length: n }, (_, code) => {
    let v = 0
    for (let i = 0; i < topN; i++) if (code & (1 << i)) v += weight[i]
    for (let t = 0; t < code >> topN; t++) v += unary[t]
    return v / total
  })
  const step = transfer[n - 1] / (n - 1)
  const inl = transfer.map((v, k) => v / step - k)
  const dnl = Float64Array.from({ length: n - 1 }, (_, k) => (transfer[k + 1] - transfer[k]) / step - 1)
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
  const samples = Float64Array.from({ length: n }, (_, i) => {
    const x = 0.5 + 0.48 * Math.sin((tau * 823 * i) / n)
    let code = 0
    for (let b = bits - 1; b >= 0; b--) {
      const trial = code + (1 << b)
      if (t[trial] <= x) code = trial
    }
    return ((code + 0.5) * 2) / t.length - 1
  })
  return {
    samples,
    bits,
    name: 'CDAC_' + bits + 'bit.csv',
    params: { ...defaults, n, win: 'Rectangular' },
    note: 'CDAC 静态传输模拟，10 MS/s 相干单音',
  }
}

// Nominal half-unit cells. Each group gets diametrically opposite pairs.
export function centroid(bits: number) {
  const pairs = 2 ** bits
  const labels: string[] = [],
    cols = 2 ** Math.ceil((bits + 1) / 2)
  const cells = 2 * pairs,
    rows = cells / cols
  for (let i = 0; i < bits; i++) for (let k = 0; k < 2 ** i; k++) labels.push('B' + i)
  labels.push('D')
  const grid = new Array<string>(cells)
  for (let k = 0; k < pairs; k++) {
    let j = 0
    const idx = Math.floor(k / cols) % 2 ? Math.floor(k / cols) * cols + cols - 1 - (k % cols) : k
    let x = idx
    for (let b = 0; b < bits; b++) {
      j = 2 * j + (x & 1)
      x >>= 1
    }
    grid[k] = grid[cells - k - 1] = labels[j]
  }
  return { grid, rows, cols }
}

// Ideal two-sided top-plate sampled SAR. Net source work during decisions only.
export function switchTrace(bits: number, vin: number, vref: number, cu: number, mcs: boolean) {
  const caps = Array.from({ length: bits }, (_, i) => (i === bits - 1 ? cu : cu * 2 ** (bits - 2 - i)))
  const total = cu * 2 ** (bits - 1),
    initial = mcs ? vref / 2 : vref
  const bp = new Array<number>(bits).fill(initial),
    bn = bp.slice()
  let vp = vin * vref,
    vn = (1 - vin) * vref,
    work = 0,
    code = 0
  return Array.from({ length: bits }, (_, i) => {
    const keep = vp >= vn - 1e-13 * vref
    code = 2 * code + Number(keep)
    const snapshot = { vp, vn, code, work, keep, delta: vp - vn }
    if (i === bits - 1) return snapshot
    const change = (bottom: number[], newV: number) => {
      const dv = newV - bottom[i],
        shift = (caps[i] * dv) / total
      bottom[i] = newV
      for (let k = 0; k < bits; k++) work += caps[k] * bottom[k] * ((k === i ? dv : 0) - shift)
      return shift
    }
    vp += change(bp, keep ? 0 : vref)
    vn += change(bn, keep ? vref : 0)
    return snapshot
  })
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

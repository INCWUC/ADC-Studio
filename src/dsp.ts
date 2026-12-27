// Full scale is the peak value of a full-scale sine, normalized to 1.
export type WindowName = 'Hann' | 'Blackman-Harris' | 'BH7' | 'Rectangular' | 'Hamming'
export type SearchMode = 'all' | 'band' | 'manual'
export const searchNames: Record<SearchMode, string> = {
  all: '全谱最强峰',
  band: '带内最强峰',
  manual: '指定输入频率',
}
export type Params = {
  fs: number
  n: number
  win: WindowName
  osr: number
  nh: number
  start: number
  frames?: number
  search?: SearchMode
  fin?: number
  dcBins?: number
  radius?: number
}
export type Source = {
  name: string
  alias?: string
  samples: Float64Array
  demo?: boolean
  example?: boolean
  bits?: number
  params: Params
  note?: string
  capture?: import('./capture').CaptureRecord
  times?: Float64Array
  localFile?: File
}
export const defaults: Params = { fs: 10e6, n: 65536, win: 'Hann', osr: 1, nh: 5, start: 0 }
export const winTypes: WindowName[] = ['Hann', 'Blackman-Harris', 'BH7', 'Hamming', 'Rectangular']
export const windowNames: Record<WindowName, string> = {
  Hann: 'Hann',
  Hamming: 'Hamming',
  Rectangular: 'Rectangular',
  'Blackman-Harris': 'Blackman-Harris · 4 项',
  BH7: 'Blackman-Harris · 7 项',
}
export const winCoeff: Record<WindowName, number[]> = {
  Hann: [0.5, -0.5],
  Hamming: [0.54, -0.46],
  Rectangular: [1],
  'Blackman-Harris': [0.35875, -0.48829, 0.14128, -0.01168],
  BH7: [
    0.27105140069342, -0.43329793923448, 0.21812299954311, -0.06592544638803, 0.01081174209837,
    -0.00077658482522, 0.00001388721735,
  ],
}
export function widthFor(w: WindowName) {
  return w === 'Rectangular' ? 0 : winCoeff[w].length
}
export function sampleTime(s: Source, i: number, fs: number) {
  return s.times?.[i] ?? i / fs
}
// Both code-edge and code-centre normalization map to the same half-open
// interval. Rounding shifts a centre-normalized record up by one whole code.
export function offsetCode(v: number, bits: number) {
  const n = 2 ** bits
  return clamp(Math.floor((v + 1) * n * 0.5), 0, n - 1)
}
export function capturedRate(s: Source) {
  const t = s.times
  if (t && t.length > 1 && t[t.length - 1] > t[0]) return (t.length - 1) / (t[t.length - 1] - t[0])
  return s.params.fs
}
export const clamp = (n: number, l: number, h: number) => Math.min(h, Math.max(l, n))
export const pow2floor = (n: number) => 2 ** Math.floor(Math.log2(n))
export const dbp = (v: number) => 10 * Math.log10(Math.max(1e-30, v))
export const amp = (db: number) => 10 ** (db / 20)
export const tau = 2 * Math.PI
export function normal(seed = 3141592) {
  let x = seed | 0
  function u() {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return ((x >>> 0) + 0.5) / 4294967296
  }
  return () => Math.sqrt(-2 * Math.log(u())) * Math.cos(tau * u())
}
export function metric(x: number, d = 2) {
  if (!Number.isFinite(x)) return '—'
  const value = x.toFixed(d)
  return value[0] === '-' && Number(value) === 0 ? value.slice(1) : value
}
export function short(x: number, d = 3) {
  return Number.isFinite(x) ? String(+x.toFixed(d)) : '—'
}
export const num = (n: number) => n.toLocaleString('en-US')
export function hz(f: number, d = 3) {
  if (!Number.isFinite(f)) return '—'
  const magnitude = Math.abs(f) * (1 + 1e-12)
  return magnitude >= 1e9
    ? short(f / 1e9, d) + ' GHz'
    : magnitude >= 1e6
      ? short(f / 1e6, d) + ' MHz'
      : magnitude >= 1e3
        ? short(f / 1e3, d) + ' kHz'
        : short(f, d) + ' Hz'
}
function demoValues(mode: number) {
  const samples = new Float64Array(262144),
    rng = normal(71 + mode)
  const bin = mode === 1 ? 603 : mode === 2 ? 10513 : 5711
  let prev = 0,
    older = 0
  for (let i = 0; i < samples.length; i++) {
    const x = (tau * bin * i) / 65536
    const r = rng()
    let y =
      amp(-1.05) * Math.sin(x) +
      amp(-84.2) * Math.sin(2 * x + 0.4) +
      amp(-79.35) * Math.cos(x * 3) +
      amp(-93.4) * Math.cos(x * 4) +
      amp(-88.3) * Math.sin(5 * x)
    if (mode === 1) y += 0.0011 * (r - 2 * prev + older) + r * 1.8e-5
    else if (mode === 2) y += 0.00054 * r + 0.00033 * Math.sin(2 * x)
    else y += 0.000039 * r + 0.000026 * (r - prev) + 0.000012 * (r - 2 * prev + older)
    samples[i] = y
    older = prev
    prev = r
  }
  return samples
}
export function makeDemo(mode = 0): Source {
  const fs = mode === 1 ? 32e6 : 10e6
  let samples: Float64Array | undefined
  return {
    name: ['SAR_ADC_10MSps.csv', 'NS_SAR_OSR16.csv', 'SAR_ADC_SS_85C.csv'][mode],
    get samples() {
      return (samples ??= demoValues(mode))
    },
    demo: true,
    params: { ...defaults, fs, osr: mode === 1 ? 16 : 1 },
    note: '本机生成的相干正弦、谐波与有色噪声，供界面和算法演示。',
  }
}

// Bluestein's transform handles arbitrary record lengths on the original
// frequency grid. Padding is internal to the convolution, not the measurement.
function chirpPlan(n: number) {
  const size = 2 ** Math.ceil(Math.log2(2 * n - 1))
  const c = new Float64Array(n),
    s = new Float64Array(n)
  const br = new Float64Array(size),
    bi = new Float64Array(size)
  const ar = new Float64Array(size),
    ai = new Float64Array(size)
  for (let i = 0; i < n; i++) {
    const phase = (Math.PI * ((i * i) % (2 * n))) / n
    c[i] = br[i] = Math.cos(phase)
    s[i] = bi[i] = Math.sin(phase)
    if (i) {
      br[size - i] = c[i]
      bi[size - i] = s[i]
    }
  }
  radix2(br, bi)
  return (re: Float64Array, im: Float64Array) => {
    for (let i = 0; i < n; i++) {
      ar[i] = re[i] * c[i] + im[i] * s[i]
      ai[i] = im[i] * c[i] - re[i] * s[i]
    }
    ar.fill(0, n)
    ai.fill(0, n)
    radix2(ar, ai)
    for (let i = 0; i < size; i++) {
      const u = ar[i] * br[i] - ai[i] * bi[i]
      ai[i] = -(ar[i] * bi[i] + ai[i] * br[i])
      ar[i] = u
    }
    radix2(ar, ai)
    for (let i = 0; i < n; i++) {
      re[i] = (ar[i] * c[i] - ai[i] * s[i]) / size
      im[i] = (-ai[i] * c[i] - ar[i] * s[i]) / size
    }
  }
}
function transformFor(n: number) {
  return n & (n - 1) ? chirpPlan(n) : radix2
}
export function fft(re: Float64Array, im: Float64Array) {
  if (!re.length || re.length !== im.length) throw Error('FFT 数组长度不符')
  transformFor(re.length)(re, im)
}
function radix2(re: Float64Array, im: Float64Array) {
  const n = re.length
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j ^= bit
    if (i < j) {
      const a = re[j],
        b = im[j]
      re[j] = re[i]
      im[j] = im[i]
      re[i] = a
      im[i] = b
    }
  }
  for (let size = 2; size <= n; size *= 2) {
    const ar = Math.cos(-tau / size),
      ai = Math.sin(-tau / size),
      h = size / 2
    for (let i = 0; i < n; i += size) {
      let wr = 1,
        wi = 0
      for (let j = i; j < i + h; j++) {
        const tr = wr * re[j + h] - wi * im[j + h],
          ti = wr * im[j + h] + wi * re[j + h]
        re[j + h] = re[j] - tr
        im[j + h] = im[j] - ti
        re[j] += tr
        im[j] += ti
        const old = wr
        wr = wr * ar - wi * ai
        wi = old * ai + wi * ar
      }
    }
  }
}
function windowVal(win: WindowName, x: number) {
  const coeff = winCoeff[win]
  let y = coeff[0]
  for (let k = 1; k < coeff.length; k++) y += coeff[k] * Math.cos(k * x)
  return y
}
// The DTFT of a periodic cosine-sum window is a sum of shifted Dirichlet kernels.
// Fit a symmetrical pair of adjacent bins for sub-bin frequency estimation.
export function peakOffset(win: WindowName, power: Float64Array, k: number, n: number) {
  if (k <= 1 || k >= power.length - 1 || win === 'Rectangular' || !power[k]) return 0
  const observed = (power[k + 1] - power[k - 1]) / (power[k] + power[k - 1] + power[k + 1])
  if (Math.abs(observed) < 1e-12) return 0
  const co = winCoeff[win]
  const response = (q: number) => {
    let re = 0,
      im = 0
    for (let m = 1 - co.length; m < co.length; m++) {
      const u = (q - m) * Math.PI
      const amplitude =
        (m ? co[Math.abs(m)] / 2 : co[0]) * (Math.abs(u) < 1e-13 ? 1 : Math.sin(u) / (n * Math.sin(u / n)))
      re += amplitude * Math.cos(u * (1 - 1 / n))
      im += amplitude * Math.sin(u * (1 - 1 / n))
    }
    return re * re + im * im
  }
  let l = 0,
    h = 0.5
  for (let i = 0; i < 22; i++) {
    const d = (l + h) * 0.5,
      a = response(1 - d),
      b = response(1 + d)
    if ((a - b) / (a + b + response(d)) < Math.abs(observed)) l = d
    else h = d
  }
  return Math.sign(observed) * (l + h) * 0.5
}
export function valid(s: Source, p: Params) {
  const { frames = 1, dcBins = 0, radius = widthFor(p.win) } = p
  if (!Number.isInteger(frames) || frames < 1 || frames > 128) return '平均段数需在 1 到 128 之间'
  if (!Number.isInteger(dcBins) || dcBins < 0 || dcBins > Math.floor(p.n / 2 / p.osr) - 12)
    return '排除低频点后有效带宽不足，请减少直流保护点数或增大 FFT 点数'
  if (!Number.isInteger(radius) || radius < 0 || radius > 64) return '谱线积分半宽需在 0 到 64 之间'
  if (p.search === 'manual' && !(p.fin && p.fin > 0 && p.fin < p.fs / 2))
    return '请输入 0 到 Fs/2 之间的基波频率'
  if (p.search === 'manual' && Math.round((p.fin! * p.n) / p.fs) <= dcBins)
    return '指定频率落在直流保护区，请增加点数或调整输入频率'
  if (p.start + p.n * frames > s.samples.length && frames > 1)
    return '该点数和平均段数需要 ' + num(p.n * frames) + ' 点，请减小点数或平均段数'
  if (!(p.fs >= 1e-3 && p.fs <= 1e14)) return '采样频率必须在 0.001 Hz 至 100 THz 之间'
  if (!Number.isInteger(p.start) || p.start < 0 || p.start + p.n > s.samples.length)
    return '起始点之后的数据不足，请减少 FFT 点数或调整起始点'
  if (!Number.isInteger(p.n) || p.n < 64 || p.n > 1048576) return 'FFT 点数必须是 64 至 1,048,576 的整数'
  if (!(p.osr >= 1 && p.n / (2 * p.osr) >= 12)) return '所选带宽少于 12 个频点，请增加点数或降低 OSR'
  if (!Number.isInteger(p.nh) || p.nh < 2 || p.nh > 12) return '谐波阶数需在 2 到 12 之间'
  return ''
}
export type Tone = {
  order: number
  bin: number
  freq: number
  db: number
  dbc: number
  inside: boolean
  overlap: boolean
  edge: boolean
  empty: boolean
}
export const toneStatus = (t: Tone) =>
  t.empty ? '未检出' : t.overlap ? '重合' : t.edge ? '跨带宽边界' : t.inside ? '带内' : '带外'
export const resolvedTone = (t: Tone) => !t.empty && !t.overlap && !t.edge
// Measure the averaged spectrum and individual records with exactly the same
// masks. A single mask array is reused, even for 128-frame averages.
function integrate(power: Float64Array, p: Params, min: number, max: number, bins: Int16Array) {
  const { fs, n, win, osr, nh, search = 'all', dcBins = 0, radius = widthFor(win) } = p
  const half = Math.floor(n / 2),
    last = Math.floor(n / 2 / osr + 1e-9),
    df = fs / n
  const searchEnd = search === 'band' ? last : half
  let peak = dcBins + 1,
    globalPeak = peak
  for (let i = 0; i <= half; i++) {
    if (i > dcBins && power[i] > power[globalPeak]) globalPeak = i
    if (i > dcBins && i <= searchEnd && power[i] > power[peak]) peak = i
  }
  if (search === 'manual') peak = Math.round(p.fin! / df)
  const delta = search === 'manual' ? p.fin! / df - peak : peakOffset(win, power, peak, n)
  const center = peak + delta
  bins.fill(0)
  const tones: Tone[] = []
  let harm = 0,
    sig = 0,
    noise = 0
  const magnitude = (lo: number, hi: number) => {
    let a = 0
    for (let j = Math.max(dcBins + 1, lo); j <= Math.min(half, hi); j++) a += power[j]
    return a
  }
  for (let k = 1; k <= nh; k++) {
    const raw = (center * k) % n,
      folded = Math.min(raw, n - raw),
      i = Math.min(half, Math.round(folded))
    const lo = Math.max(dcBins + 1, i - radius),
      hi = Math.min(half, i + radius)
    let overlap = i - radius <= dcBins
    // Flag both members, including multi-way collisions, even if an earlier
    // unresolved product did not claim bins in the integration mask.
    for (const previous of tones)
      if (Math.abs(previous.bin - i) <= 2 * radius) {
        previous.overlap = true
        overlap = true
      }
    const inside = folded <= n / (2 * osr) + 1e-6
    const edge =
      (last < half && lo <= last && (hi > last || !inside)) ||
      (k === 1 && inside && (i + radius > last || i === n / 2))
    const a = magnitude(lo, inside ? Math.min(hi, last) : hi)
    if (!overlap && inside) {
      for (let j = lo; j <= Math.min(last, hi); j++) bins[j] = k
      if (k === 1) sig = a
      else harm += a
    }
    tones.push({
      order: k,
      bin: i,
      freq: folded * df,
      db: dbp(a),
      dbc: k === 1 ? 0 : dbp(a) - tones[0].db,
      inside,
      overlap,
      edge,
      empty: k === 1 ? max - min < 1e-14 || a <= 1e-28 : tones[0].empty,
    })
  }
  let count = 0
  for (let i = dcBins + 1; i <= last; i++)
    if (!bins[i]) {
      noise += power[i]
      count++
    }
  const reason =
    max - min < 1e-14
      ? '数据没有交流分量'
      : !tones[0].inside
        ? '基波超出分析带宽'
        : peak - radius <= dcBins || tones[0].edge
          ? '基波过于接近直流或带宽边界'
          : sig <= 1e-28
            ? '选定的基波没有足够能量'
            : count < 3
              ? '有效噪声频点不足'
              : tones[0].overlap
                ? '基波与折叠谐波无法分离'
                : ''
  const sndr = !reason && sig > 1e-28 && noise + harm > 1e-28 ? dbp(sig) - dbp(noise + harm) : NaN
  return { peak, globalPeak, delta, tones, sig, harm, noise, count, reason, sndr }
}
export type FrameResult = {
  index: number
  start: number
  time: number
  endTime: number
  dc: number
  clip: number
  peak: number
  freq: number
  level: number
  sndr: number
  reason: string
}
export function frameStats(rows: FrameResult[], df: number) {
  const good = rows.filter((v) => !v.reason && Number.isFinite(v.sndr))
  const span = (key: 'level' | 'sndr' | 'freq') =>
    good.length > 1 ? Math.max(...good.map((v) => v[key])) - Math.min(...good.map((v) => v[key])) : NaN
  const freq = span('freq') / df,
    level = span('level'),
    sndr = span('sndr')
  const incomplete = rows.length - good.length
  const warnings: string[] = []
  if (incomplete) warnings.push(incomplete + ' 段无法单独测量')
  if (freq > 0.5) warnings.push('主峰相差 ' + short(freq, 3) + ' 个频点')
  if (level > 1) warnings.push('基波电平极差 ' + metric(level) + ' dB')
  if (sndr > 3) warnings.push('SNDR 极差 ' + metric(sndr) + ' dB')
  const worst = good.reduce<FrameResult | undefined>((a, b) => (!a || a.sndr > b.sndr ? b : a), undefined)
  return { incomplete, level, sndr, freq, worst: worst?.index, warnings }
}
export function analyze(s: Source, p: Params) {
  const msg = valid(s, p)
  if (msg) throw new Error(msg)
  const { fs, n, win, osr, start, frames = 1, search = 'all', dcBins = 0, radius = widthFor(win) } = p
  const half = Math.floor(n / 2),
    last = Math.floor(n / 2 / osr + 1e-9),
    df = fs / n
  const x = s.samples.subarray(start, start + n * frames)
  let dc = 0,
    min = Infinity,
    max = -Infinity,
    clip = 0
  const segments: FrameResult[] = []
  const bins = new Int16Array(half + 1)
  const re = new Float64Array(n),
    im = new Float64Array(n),
    taper = new Float64Array(n)
  let sum = 0,
    sum2 = 0
  for (let i = 0; i < n; i++) {
    const w = windowVal(win, (tau * i) / n)
    taper[i] = w
    sum += w
    sum2 += w * w
  }
  const spectrum = new Float64Array(half + 1),
    power = new Float64Array(half + 1)
  const enbw = (n * sum2) / (sum * sum)
  // Average one-sided, energy-normalized periodograms in linear units.
  // Subtract the weighted DC of each record so an off-bin sine does not
  // create an artificial copy of the analysis window at the DC boundary.
  const transform = transformFor(n)
  for (let j = 0; j < frames; j++) {
    const offset = j * n
    let mean = 0,
      sumRaw = 0,
      low = Infinity,
      high = -Infinity,
      over = 0
    for (let i = 0; i < n; i++) {
      const v = x[offset + i]
      if (!Number.isFinite(v)) throw Error('采样段存在空值或非数值。')
      mean += v * taper[i]
      sumRaw += v
      low = Math.min(low, v)
      high = Math.max(high, v)
      if (Math.abs(v) > 1.00000001) over++
    }
    dc += sumRaw
    clip += over
    min = Math.min(min, low)
    max = Math.max(max, high)
    mean /= sum
    for (let i = 0; i < n; i++) re[i] = (x[offset + i] - mean) * taper[i]
    im.fill(0)
    transform(re, im)
    for (let i = 0; i <= half; i++) {
      const energy = ((re[i] ** 2 + im[i] ** 2) * (i === 0 || i === n / 2 ? 2 : 4)) / (n * sum2)
      power[i] += energy / frames
      if (frames > 1) re[i] = energy
    }
    if (frames > 1) {
      const one = integrate(re.subarray(0, half + 1), p, low, high, bins)
      const first = start + offset
      segments.push({
        index: j,
        start: first,
        time: sampleTime(s, first, fs),
        endTime: sampleTime(s, first + n - 1, fs),
        dc: sumRaw / n,
        clip: over,
        peak: one.peak,
        freq: one.reason ? NaN : one.tones[0].freq,
        level: one.reason ? NaN : one.tones[0].db,
        sndr: one.sndr,
        reason: one.reason || (!Number.isFinite(one.sndr) ? '无可分辨噪声或失真' : ''),
      })
    }
  }
  dc /= x.length
  for (let k = 0; k <= half; k++) spectrum[k] = dbp(power[k] * enbw)
  const { peak, globalPeak, delta, tones, sig, harm, noise, count, reason, sndr } = integrate(
    power,
    p,
    min,
    max,
    bins,
  )
  const stability = frameStats(segments, df)
  // Pick local maxima other than F1 and integrate them using the same mask
  // used for the fundamental. Adjacent overlapping candidates share a rank.
  const candidates: { bin: number; power: number }[] = []
  if (!reason) {
    for (let i = dcBins + 1; i <= last; i++) {
      if (bins[i] === 1 || power[i] < 1e-28) continue
      if (i > dcBins + 1 && bins[i - 1] !== 1 && power[i - 1] > power[i]) continue
      if (i < last && bins[i + 1] !== 1 && power[i + 1] >= power[i]) continue
      let val = 0
      for (let k = Math.max(dcBins + 1, i - radius); k <= Math.min(last, i + radius); k++)
        if (bins[k] !== 1) val += power[k]
      if (candidates.length === 10 && candidates[9].power >= val) continue
      const near = candidates.find((c) => Math.abs(c.bin - i) <= 2 * radius)
      if (near && near.power >= val) continue
      for (let j = candidates.length - 1; j >= 0; j--)
        if (Math.abs(candidates[j].bin - i) <= 2 * radius) candidates.splice(j, 1)
      const pos = candidates.findIndex((c) => c.power < val)
      candidates.splice(pos === -1 ? candidates.length : pos, 0, { bin: i, power: val })
      if (candidates.length > 10) candidates.pop()
    }
  }
  const spurBin = candidates[0]?.bin ?? 0,
    spur = candidates[0]?.power ?? 0
  const spurs = candidates.map((v) => ({
    bin: v.bin,
    db: dbp(v.power),
    dbc: dbp(v.power) - dbp(sig),
    freq: v.bin * df,
    order: tones[bins[v.bin] - 1] && resolvedTone(tones[bins[v.bin] - 1]) ? bins[v.bin] : 0,
  }))
  const ratio = (a: number, b: number) => (!reason && a > 1e-28 && b > 1e-28 ? dbp(a) - dbp(b) : NaN)
  const unresolved = tones.some((t) => (t.inside && t.overlap) || t.edge)
  const snr = unresolved ? NaN : ratio(sig, noise),
    sfdr = ratio(sig, spur),
    thd = unresolved ? NaN : ratio(harm, sig)
  const enob = (sndr - 1.76) / 6.02
  const floor = !reason && !unresolved && noise > 1e-28 && count > 0 ? dbp((noise * enbw) / count) : NaN
  const density = floor - dbp(df * enbw)
  const noiseDb = !reason && !unresolved && noise > 1e-28 ? dbp(noise) : NaN
  const integratedRms = Number.isFinite(noiseDb) ? Math.sqrt(noise / 2) : NaN
  // Fit median dBFS/bin in logarithmic bands, discarding strong tones.
  // This is a spectrum slope, not an estimate of the modulator order.
  const stop = Math.min(last, Math.floor(n / 8)),
    first = Math.max(dcBins + 1, 4, Math.ceil(stop / 16))
  const { slope, slopeFit, slopeGroups } = reason
    ? { slope: NaN, slopeFit: NaN, slopeGroups: 0 }
    : noiseTrend(spectrum, bins, df, first, stop)
  const segmentPower = (start: number, end: number) => {
    let sum = 0
    for (let i = start; i < end; i++) sum += (x[i] - dc) ** 2
    return sum / (end - start)
  }
  const blocks = x.length >> 3
  const drift =
    peak >= 48 ? dbp(segmentPower(0, blocks)) - dbp(segmentPower(x.length - blocks, x.length)) : NaN
  const leakage =
    win === 'Rectangular' && peak < half && Math.max(power[peak + 1], power[peak - 1]) > power[peak] * 1e-5
  return {
    spectrum,
    power,
    segments,
    stability,
    signalHz: tones[0].empty ? NaN : tones[0].freq,
    spurs,
    density,
    noiseDb,
    integratedRms,
    frames,
    search,
    radius,
    dcBins,
    globalPeak,
    tones,
    enob,
    sndr,
    snr,
    sfdr,
    thd,
    floor,
    enbw,
    df,
    last,
    half,
    peak,
    dc,
    min,
    max,
    clip,
    x,
    spurBin,
    leakage,
    drift,
    slope,
    slopeFit,
    slopeGroups,
    slopeLo: df * first,
    slopeHi: df * stop,
    offsetBins: Math.abs(delta),
    reason,
    p,
    source: s,
  }
}
export function noiseTrend(
  spectrum: Float64Array,
  mask: Int16Array,
  df: number,
  first: number,
  stop: number,
  maxPerBand = Infinity,
) {
  if (first >= stop) return { slope: NaN, slopeFit: NaN, slopeGroups: 0 }
  const groups: { f: number; db: number }[] = []
  for (let j = 0; j < 8; j++) {
    const left = Math.floor(first * (stop / first) ** (j / 8)),
      right = Math.floor(first * (stop / first) ** ((j + 1) / 8))
    const vals: number[] = []
    for (let k = left; k < right; k += Math.max(1, Math.ceil((right - left) / maxPerBand)))
      if (!mask[k] && spectrum[k] > -250) vals.push(spectrum[k])
    if (vals.length >= 5) {
      vals.sort((a, b) => a - b)
      groups.push({ f: Math.sqrt(left * right) * df, db: vals[vals.length >> 1] })
    }
  }
  const xm = groups.reduce((s, v) => s + Math.log10(v.f), 0) / Math.max(1, groups.length)
  const slope =
    groups.length < 5
      ? NaN
      : groups.reduce((s, v) => s + (Math.log10(v.f) - xm) * v.db, 0) /
        groups.reduce((s, v) => s + (Math.log10(v.f) - xm) ** 2, 0)
  const ym = groups.reduce((s, v) => s + v.db, 0) / Math.max(1, groups.length)
  const slopeFit =
    1 -
    groups.reduce((s, v) => s + (v.db - ym - slope * (Math.log10(v.f) - xm)) ** 2, 0) /
      groups.reduce((s, v) => s + (v.db - ym) ** 2, 0)
  return { slope, slopeFit, slopeGroups: groups.length }
}
export type Analysis = ReturnType<typeof analyze>
export const metricInfo = [
  ['enob', 'ENOB', 'bit', '有效位数，按 (SNDR − 1.76) / 6.02 换算，未补偿输入幅度。'],
  ['sndr', 'SNDR', 'dB', '信噪失真比，基波功率与带内噪声及失真总功率之比。'],
  ['snr', 'SNR', 'dB', '信噪比，排除直流、基波及指定阶数的谐波。'],
  ['sfdr', 'SFDR', 'dBc', '无杂散动态范围，基波与带内最大杂散的功率比。'],
  ['thd', 'THD', 'dBc', '总谐波失真，已识别的带内谐波总功率与基波功率之比。'],
] as const

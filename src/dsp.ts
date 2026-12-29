import {
  dbp,
  amp,
  offsetCode,
  planFft as transformFor,
  windowCoefficients,
  peakOffset,
  noiseTrend as trend,
  analyzeSpectrum,
} from '../_build/adc-kernel.mjs'
export { dbp, amp, offsetCode, peakOffset }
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
export const winCoeff = Object.fromEntries(winTypes.map((k) => [k, windowCoefficients(k)])) as Record<
  WindowName,
  number[]
>
export function widthFor(w: WindowName) {
  return w === 'Rectangular' ? 0 : winCoeff[w].length
}
export function sampleTime(s: Source, i: number, fs: number) {
  return s.times?.[i] ?? i / fs
}
export function capturedRate(s: Source) {
  const t = s.times
  if (t && t.length > 1 && t[t.length - 1] > t[0]) return (t.length - 1) / (t[t.length - 1] - t[0])
  return s.params.fs
}
export const clamp = (n: number, l: number, h: number) => Math.min(h, Math.max(l, n))
export const pow2floor = (n: number) => 2 ** Math.floor(Math.log2(n))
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

export function fft(re: Float64Array, im: Float64Array) {
  if (!transformFor(re.length)(re, im)) throw Error('FFT 数组长度不符')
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
  if (msg) throw Error(msg)
  const { fs, n, win, nh, osr, start, frames = 1, search = 'all', dcBins = 0, radius = widthFor(win) } = p
  const x = s.samples.subarray(start, start + n * frames)
  const r = analyzeSpectrum(x, n, fs, win, osr, nh, frames, dcBins, radius, search, p.fin ?? 0)
  if (!r) throw Error('采样段存在空值或非数值。')
  const {
    segments: raw,
    trend,
    noise_db: noiseDb,
    integrated_rms: integratedRms,
    global_peak: globalPeak,
    slope_lo: slopeLo,
    slope_hi: slopeHi,
    offset_bins: offsetBins,
    ...metrics
  } = r
  const segments: FrameResult[] = raw.map((row) => {
    const first = start + row.start
    return { ...row, start: first, time: sampleTime(s, first, fs), endTime: sampleTime(s, first + n - 1, fs) }
  })
  return {
    ...metrics,
    segments,
    stability: frameStats(segments, r.df),
    signalHz: r.tones[0].empty ? NaN : r.tones[0].freq,
    noiseDb,
    integratedRms,
    frames,
    search,
    radius,
    dcBins,
    globalPeak,
    x,
    spurBin: r.spurs[0]?.bin ?? 0,
    slope: trend.slope,
    slopeFit: trend.fit,
    slopeGroups: trend.groups,
    slopeLo,
    slopeHi,
    offsetBins,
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
  const t = trend(spectrum, mask, df, first, stop, maxPerBand)
  return { slope: t.slope, slopeFit: t.fit, slopeGroups: t.groups }
}
export type Analysis = ReturnType<typeof analyze>
export const metricInfo = [
  ['enob', 'ENOB', 'bit', '有效位数，按 (SNDR − 1.76) / 6.02 换算，未补偿输入幅度。'],
  ['sndr', 'SNDR', 'dB', '信噪失真比，基波功率与带内噪声及失真总功率之比。'],
  ['snr', 'SNR', 'dB', '信噪比，排除直流、基波及指定阶数的谐波。'],
  ['sfdr', 'SFDR', 'dBc', '无杂散动态范围，基波与带内最大杂散的功率比。'],
  ['thd', 'THD', 'dBc', '总谐波失真，已识别的带内谐波总功率与基波功率之比。'],
] as const

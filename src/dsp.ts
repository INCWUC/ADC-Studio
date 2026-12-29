import {
  dbp,
  normal as noiseSource,
  demoValues,
  amp,
  offsetCode,
  planFft as transformFor,
  windowCoefficients,
  peakOffset,
  noiseTrend as trend,
  analyzeSpectrum,
  formatNumber,
  shortDecimal,
  formatCount,
  formatHz,
  frameStats as segmentStats,
  fftIssue,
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
export const normal = (seed = 3141592) => noiseSource(seed | 0)
export const metric = (x: number, d = 2) => formatNumber(x, d)
export const short = (x: number, d = 3) => shortDecimal(x, d)
export const num = formatCount
export const hz = (f: number, d = 3) => formatHz(f, d)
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
  const input = (v: unknown) => (typeof v === 'number' ? v : NaN)
  return fftIssue(
    {
      fs: input(p.fs),
      n: input(p.n),
      osr: input(p.osr),
      start: input(p.start),
      nh: input(p.nh),
      frames: input(frames),
      dcBins: input(dcBins),
      radius: input(radius),
      manual: p.search === 'manual',
      fin: input(p.fin),
    },
    s.samples.length,
  )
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
  const result = segmentStats(rows, df)
  return { ...result, worst: result.worst ?? undefined }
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

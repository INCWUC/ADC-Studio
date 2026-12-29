import { type Analysis, metric, short } from './dsp'
import { adcFom } from './models'
import { families, type Paper, type Bounds } from './survey'
import type { BatchRow, Plan } from './measure'

export const axisLabels = {
  sndr: 'SNDR HF (dB)',
  power: '功耗 (mW)',
  walden: 'Walden (fJ/step)',
  schreier: 'Schreier (dB)',
}
export type Axis = keyof typeof axisLabels
export const axes = Object.keys(axisLabels) as Axis[]
export const factors = [1.25, 1.5, 2, 3, 5, 10]
export type DesignPoint = {
  name: string
  source: 'manual' | 'fft' | 'demo' | 'pvt' | 'pvtDemo'
  review?: boolean
  fs: number
  bw: number
  sndr: number
  power: number | null
  fin: number | null
}
// Keep the reference point in the v0.7 field. Additional points are stored
// once, in display order with the reference omitted. Its index restores A–F.
export type Benchmark = {
  design: DesignPoint | null
  factor: number
  view: 'all' | 'near' | 'zoom'
  group?: { index: number; others: DesignPoint[] }
}
export const emptyBenchmark: Benchmark = { design: null, factor: 2, view: 'all' }
export const sourceLabel = {
  manual: '手动输入',
  demo: '示例 FFT',
  fft: 'FFT 快照',
  pvt: 'PVT 快照',
  pvtDemo: 'PVT 示例',
}
export const maxDesigns = 6
export const designLetter = (slot: number) => 'ABCDEF'[slot]
export const designIndex = (bench: Benchmark) => bench.group?.index ?? 0
export function designList(bench: Benchmark): DesignPoint[] {
  if (!bench.design) return []
  const points = bench.group?.others.slice() ?? []
  points.splice(designIndex(bench), 0, bench.design)
  return points
}
export function designGroup(bench: Benchmark, points: DesignPoint[], index: number): Benchmark {
  if (points.length > maxDesigns || index < 0 || !Number.isInteger(index) || index >= points.length)
    throw Error('设计点数量或基准位置无效')
  const others = points.filter((_, i) => i !== index)
  return {
    design: points[index],
    factor: bench.factor,
    view: bench.view,
    ...(others.length ? { group: { index, others } } : {}),
  }
}
export function selectDesign(bench: Benchmark, index: number) {
  return designGroup(bench, designList(bench), index)
}
export function editDesignPoint(bench: Benchmark, index: number, point: DesignPoint | null): Benchmark {
  const points = designList(bench)
  if (!Number.isInteger(index) || index < 0 || index >= points.length) throw Error('设计点不存在')
  let ref = designIndex(bench)
  if (point) points[index] = point
  else {
    points.splice(index, 1)
    if (!points.length) return emptyBenchmark
    if (index < ref || ref === points.length) ref--
  }
  return designGroup(bench, points, ref)
}
export function appendDesigns(bench: Benchmark, added: DesignPoint[], focus: number | null = null) {
  const current = designList(bench)
  if (
    !added.length ||
    added.some((d) => designError(d)) ||
    (focus !== null && (!Number.isInteger(focus) || focus < 0 || focus >= added.length))
  )
    throw Error('请检查设计点数据')
  const index = focus === null ? designIndex(bench) : current.length + focus
  return designGroup({ ...bench, view: bench.design ? bench.view : 'zoom' }, [...current, ...added], index)
}

// PVT reuses the executed FFT plan for every valid row. The observed input
// clock (row.result.fs) and the settings currently in the form may differ.
export function pvtPoint(row: BatchRow, plan: Plan, example: boolean): DesignPoint {
  const r = row.result
  if (!r || row.error || !Number.isFinite(r.sndr)) throw Error('此工况缺少有效的 SNDR')
  const { fs, osr } = plan.params
  const process = /^(?:TT|FF|SS|FS|SF|TYP|SLOW|FAST)$/.test(row.process) ? row.process : ''
  const vdd = Number.isFinite(row.vdd) ? row.vdd + 'V' : ''
  const temp = Number.isFinite(row.temp) ? row.temp + '°C' : ''
  const run = row.run && /^\d+$/.test(row.run) ? 'MC' + row.run : ''
  const name = [process, vdd, temp, run].filter(Boolean).join(' ')
  const point: DesignPoint = {
    name: (name || '工况 ' + (row.index + 1)).slice(0, 32),
    source: example ? 'pvtDemo' : 'pvt',
    fs,
    bw: fs / (2 * osr),
    sndr: r.sndr,
    power: null,
    fin: Number.isFinite(r.fin) ? r.fin : null,
    review: !!(r.clip || r.unstable || r.sndr > 200 || !Number.isFinite(r.sfdr) || !Number.isFinite(r.enob)),
  }
  return point
}
export type OperatingPoint = { fs: number; bw: number }
export type Performance = Pick<Paper, Axis>

// Only copy the applied measurement. No source file, path, array or inferred power.
export function spectrumPoint(a: Analysis): DesignPoint {
  return {
    name: '我的 ADC',
    source: a.source.demo || a.source.example ? 'demo' : 'fft',
    fs: a.p.fs,
    bw: a.p.fs / (2 * a.p.osr),
    sndr: a.sndr,
    power: null,
    fin: Number.isFinite(a.signalHz) ? a.signalHz : null,
  }
}
export function designError(d: DesignPoint) {
  if (
    typeof d.name !== 'string' ||
    !d.name.trim() ||
    d.name.length > 32 ||
    /[\u0000-\u001f\u007f\ufffe\uffff]/.test(d.name)
  )
    return '请填写 1 到 32 个字符的设计名称。'
  if (!Number.isFinite(d.fs) || d.fs <= 0) return '采样率需要大于零。'
  if (!Number.isFinite(d.bw) || d.bw <= 0) return '信号带宽需要大于零。'
  if (d.bw > (d.fs / 2) * (1 + 1e-12)) return '信号带宽不能超过采样率的一半。'
  if (!Number.isFinite(d.sndr)) return '请填写有效的 SNDR。'
  if (d.power !== null && (!Number.isFinite(d.power) || d.power <= 0)) return '功耗需要大于零，未知时可留空。'
  // Bound the number of decades/ticks even for malformed project files.
  if (
    d.bw < 1e-9 ||
    d.fs > 1e15 ||
    Math.abs(d.sndr) > 1000 ||
    (d.power !== null && (d.power < 1e-18 || d.power > 1e9))
  )
    return '数值超出绘图范围，请核对单位。'
  return ''
}
export function performanceOf(d: DesignPoint): Performance {
  const { power, sndr, bw } = d
  if (power === null) return { sndr, power: null, walden: null, schreier: null }
  const { walden, schreier } = adcFom(sndr, bw, power)
  return { sndr, power, walden, schreier }
}

// The larger of the two symmetric factors decides inclusion. Both dimensions
// must satisfy the limit. Tie-break on the other factor, then the Survey row.
export function proximity(p: OperatingPoint, d: OperatingPoint) {
  const speed = Math.max(p.fs / d.fs, d.fs / p.fs)
  const width = Math.max(p.bw / d.bw, d.bw / p.bw)
  return { worst: Math.max(speed, width), other: Math.min(speed, width) }
}
export function neighbors(rows: Paper[], d: DesignPoint, factor: number) {
  return rows
    .filter((p) => p.fs > 0 && p.bw > 0)
    .map((p) => ({ p, ...proximity(p, d) }))
    .filter((item) => item.worst <= factor * (1 + 1e-12))
    .sort((a, b) => a.worst - b.worst || a.other - b.other || a.p.index - b.p.index)
    .map((item) => item.p)
}
export function plottable(n: number | null, axis: Axis): n is number {
  return n !== null && Number.isFinite(n) && (!(axis === 'power' || axis === 'walden') || n > 0)
}
export function distribution(rows: Performance[], axis: Axis) {
  const values = rows
    .map((p) => p[axis])
    .filter((v): v is number => plottable(v, axis))
    .sort((a, b) => a - b)
  const n = values.length
  return { count: n, median: n ? (values[(n - 1) >> 1] + values[n >> 1]) / 2 : null }
}
export const scaleValue = (v: number, axis: Axis) => (axis === 'power' ? v * 1e3 : v)
export function concise(value: number) {
  return (Math.abs(value) > 0 && Math.abs(value) < 0.001) || Math.abs(value) >= 1e5
    ? value.toExponential(2)
    : short(value)
}
export function reading(n: number | null, axis: Axis) {
  if (!plottable(n, axis)) return '—'
  if (axis === 'power') {
    if (n >= 1) return concise(n) + ' W'
    if (n >= 1e-3) return concise(n * 1e3) + ' mW'
    if (n >= 1e-6) return concise(n * 1e6) + ' µW'
    return concise(n * 1e9) + ' nW'
  }
  return axis === 'walden' ? concise(n) + ' fJ/step' : metric(n) + ' dB'
}
export function difference(mine: number | null, base: number | null, axis: Axis) {
  if (!plottable(mine, axis) || !plottable(base, axis)) return '—'
  if (axis === 'power' || axis === 'walden') return concise(mine / base) + ' ×'
  const delta = +(mine - base).toFixed(2)
  return (delta > 0 ? '+' : '') + metric(delta) + ' dB'
}

export function benchmarkRows(d: DesignPoint, rows: Paper[], factor: number) {
  const mine = performanceOf(d)
  const values = (m: Performance) => [m.sndr, m.power, m.walden, m.schreier]
  const delta = (a: number | null, b: number | null, ratio = false) =>
    a === null || b === null || (ratio && b <= 0) ? null : ratio ? a / b : a - b
  return [
    [
      'Source',
      'Name',
      'Venue',
      'Year',
      'ID',
      'Architecture',
      'DOI',
      'fs_Sps',
      'BW_Hz',
      'fin_Hz',
      'SNDR_dB',
      'Power_W',
      'Walden_fJ_per_step',
      'Schreier_dB',
      'Max_factor',
      'Distance_factor',
      'Design_minus_survey_SNDR_dB',
      'Design_over_survey_power',
      'Design_over_survey_Walden',
      'Design_minus_survey_Schreier_dB',
    ],
    [
      sourceLabel[d.source],
      d.name,
      null,
      null,
      null,
      null,
      null,
      d.fs,
      d.bw,
      d.fin,
      ...values(mine),
      factor,
      1,
      null,
      null,
      null,
      null,
    ],
    ...rows.map((p) => [
      'B. Murmann ADC Performance Survey 1997-2026 (2026-08-01), HF',
      p.title,
      p.venue,
      p.year,
      p.id,
      p.arch,
      p.doi,
      p.fs,
      p.bw,
      null,
      ...values(p),
      factor,
      proximity(p, d).worst,
      delta(d.sndr, p.sndr),
      delta(d.power, p.power, true),
      delta(mine.walden, p.walden, true),
      delta(mine.schreier, p.schreier),
    ]),
  ]
}

export function designTable(bench: Benchmark) {
  const baseline = bench.design
  if (!baseline) return []
  const base = performanceOf(baseline)
  return [
    [
      'Slot',
      'Name',
      'Reference',
      'Source',
      'Review',
      'fs_Sps',
      'BW_Hz',
      'OSR',
      'fin_Hz',
      'SNDR_dB',
      'Power_W',
      'Walden_fJ_per_step',
      'Schreier_dB',
      'SNDR_minus_reference_dB',
      'Power_over_reference',
      'Walden_over_reference',
      'Schreier_minus_reference_dB',
    ],
    ...designList(bench).map((point, index) => {
      const m = performanceOf(point)
      return [
        designLetter(index),
        point.name,
        index === designIndex(bench) ? 1 : 0,
        sourceLabel[point.source],
        point.review ? 1 : 0,
        point.fs,
        point.bw,
        point.fs / (2 * point.bw),
        point.fin,
        point.sndr,
        point.power,
        m.walden,
        m.schreier,
        point.sndr - baseline.sndr,
        point.power !== null && baseline.power !== null ? point.power / baseline.power : null,
        m.walden !== null && base.walden !== null ? m.walden / base.walden : null,
        m.schreier !== null && base.schreier !== null ? m.schreier - base.schreier : null,
      ]
    }),
  ]
}

export const mapKeys = [
  'map-benchmark',
  'map-x',
  'map-y',
  'map-types',
  'map-all-types',
  'map-ranges',
  'map-query',
  'map-venue',
  'map-year',
  'map-sort',
]
export function validMapSettings(tools: Record<string, unknown>) {
  const b = tools['map-benchmark'] as Benchmark | undefined
  if (b !== undefined) {
    if (
      !b ||
      !factors.includes(b.factor) ||
      !['all', 'near', 'zoom'].includes(b.view) ||
      (b.view !== 'all' && !b.design)
    )
      return false
    if (b.group !== undefined) {
      const g = b.group
      if (
        !b.design ||
        !g ||
        !Array.isArray(g.others) ||
        g.others.length < 1 ||
        g.others.length >= maxDesigns ||
        !Number.isInteger(g.index) ||
        g.index < 0 ||
        g.index > g.others.length
      )
        return false
    }
    if (b.design !== null && !b.design) return false
    if (
      !designList(b).every(
        (d) =>
          d &&
          !designError(d) &&
          typeof d.source === 'string' &&
          Object.hasOwn(sourceLabel, d.source) &&
          (d.review === undefined || typeof d.review === 'boolean') &&
          (d.fin === null || (Number.isFinite(d.fin) && d.fin >= 0 && d.fin <= (d.fs / 2) * (1 + 1e-12))),
      )
    )
      return false
  }
  const types = tools['map-types']
  if (
    types !== undefined &&
    (!Array.isArray(types) ||
      types.length > families.length ||
      !types.every((tag) => families.includes(tag)) ||
      new Set(types).size !== types.length)
  )
    return false
  const ranges = tools['map-ranges'] as Record<string, Bounds> | undefined
  if (
    ranges !== undefined &&
    (!ranges ||
      ![ranges.bw, ranges.fs].every(
        (r) =>
          r &&
          typeof r.min === 'string' &&
          typeof r.max === 'string' &&
          [0, 1, 2, 3].includes(r.unit) &&
          (r.custom === undefined || typeof r.custom === 'boolean'),
      ))
  )
    return false
  const options: Record<string, unknown[]> = {
    'map-x': ['fs', 'bw'],
    'map-y': axes,
    'map-venue': ['all', 'ISSCC', 'VLSI'],
    'map-all-types': [true, false],
    'map-sort': ['year', 'sndr', 'power', 'bw', 'fs', 'schreier', ...(b?.design ? ['nearest'] : [])],
  }
  if (Object.keys(options).some((k) => Object.hasOwn(tools, k) && !options[k].includes(tools[k])))
    return false
  const year = tools['map-year'] as number | undefined
  return (
    (year === undefined || (Number.isInteger(year) && year >= 1997 && year <= 2026)) &&
    (!Object.hasOwn(tools, 'map-query') || typeof tools['map-query'] === 'string')
  )
}

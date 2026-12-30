import * as engine from '../_build/adc-kernel.mjs'
import type { Analysis } from './dsp'
import { adcFom } from './models'
import { families, type Paper } from './survey'
import { conditionRows, type BatchRow, type Plan } from './measure'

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
  const points = engine.designOrder(bench.design, designIndex(bench), bench.group?.others ?? [])
  if (!points) throw Error('设计点数量或基准位置无效')
  return points
}
export function designGroup(bench: Benchmark, points: DesignPoint[], index: number): Benchmark {
  const selected = Number.isInteger(index) && engine.designSelection(points, index)
  if (!selected) throw Error('设计点数量或基准位置无效')
  const { design, others } = selected
  return {
    design,
    factor: bench.factor,
    view: bench.view,
    ...(others.length ? { group: { index, others } } : {}),
  }
}
function change(bench: Benchmark, action: 'select' | 'edit' | 'add', index: number, items: DesignPoint[]) {
  const group =
    Number.isInteger(index) &&
    engine.changeDesign(designList(bench), designIndex(bench), action, index, items)
  if (!group) throw Error(action === 'edit' ? '设计点不存在' : '设计点数量或基准位置无效')
  return group.points.length ? designGroup(bench, group.points, group.reference) : emptyBenchmark
}
export function selectDesign(bench: Benchmark, index: number) {
  return change(bench, 'select', index, [])
}
export function editDesignPoint(bench: Benchmark, index: number, point: DesignPoint | null): Benchmark {
  return change(bench, 'edit', index, point ? [point] : [])
}
export function appendDesigns(bench: Benchmark, added: DesignPoint[], focus: number | null = null) {
  if (
    !added.length ||
    added.some((d) => designError(d)) ||
    (focus !== null && (!Number.isInteger(focus) || focus < 0 || focus >= added.length))
  )
    throw Error('请检查设计点数据')
  return change(bench.design ? bench : { ...bench, view: 'zoom' }, 'add', focus ?? -1, added)
}

// PVT reuses the executed FFT plan for every valid row. The observed input
// clock (row.result.fs) and the settings currently in the form may differ.
export function pvtPoint(row: BatchRow, plan: Plan, example: boolean): DesignPoint {
  const p = engine.pvtPoint(conditionRows([row])[0], plan.params.fs, plan.params.osr, example)
  if (!p) throw Error('此工况缺少有效的 SNDR')
  return restorePoint(p)
}
export type OperatingPoint = { fs: number; bw: number }
export type Performance = Pick<Paper, Axis>

// Only copy the applied measurement. No source file, path, array or inferred power.
export function spectrumPoint(a: Analysis): DesignPoint {
  return restorePoint(engine.spectrumPoint(a, !!(a.source.demo || a.source.example)))
}
export const designError = engine.designIssue
export function performanceOf(d: DesignPoint): Performance {
  const { power, sndr, bw } = d
  if (power === null) return { sndr, power: null, walden: null, schreier: null }
  const { walden, schreier } = adcFom(sndr, bw, power)
  return { sndr, power, walden, schreier }
}

// The larger of the two symmetric factors decides inclusion. Both dimensions
// must satisfy the limit. Tie-break on the other factor, then the Survey row.
export function proximity(p: OperatingPoint, d: OperatingPoint) {
  return engine.proximity(p.fs, p.bw, d.fs, d.bw)
}
export function neighbors(rows: Paper[], d: DesignPoint, factor: number) {
  return engine.neighbors(rows, d.fs, d.bw, factor).map((i) => rows[i])
}
export function plottable(n: number | null, axis: Axis): n is number {
  return n !== null && Number.isFinite(n) && (!(axis === 'power' || axis === 'walden') || n > 0)
}
export function distribution(rows: Performance[], axis: Axis) {
  const { count, median } = engine.distribution(
    rows.map((row) => row[axis] ?? NaN),
    axis === 'power' || axis === 'walden',
  )
  return { count, median: count ? median : null }
}
export const scaleValue = (v: number, axis: Axis) => (axis === 'power' ? v * 1e3 : v)
export const concise = engine.concise
export function reading(n: number | null, axis: Axis) {
  return engine.reading(n ?? NaN, axis)
}
export function difference(mine: number | null, base: number | null, axis: Axis) {
  return engine.difference(mine ?? NaN, base ?? NaN, axis)
}

export function pointInfo(d: DesignPoint) {
  return {
    ...d,
    review: d.review === undefined ? -1 : Number(d.review),
    known: d.power !== null,
    power: d.power ?? NaN,
    fin: d.fin ?? NaN,
  }
}
export type PointInfo = ReturnType<typeof pointInfo>
export function restorePoint({ known, review, power, fin, ...point }: PointInfo): DesignPoint {
  return {
    ...point,
    power: known ? power : null,
    fin: Number.isFinite(fin) ? fin : null,
    ...(review < 0 ? {} : { review: !!review }),
  }
}

export function benchmarkRows(d: DesignPoint, rows: Paper[], factor: number) {
  return engine.benchmarkRows(
    pointInfo(d),
    rows.map((p) => ({
      title: p.title,
      venue: p.venue,
      year: p.year,
      id: p.id,
      arch: p.arch,
      doi: p.doi,
      fs: p.fs,
      bw: p.bw,
      sndr: p.sndr ?? NaN,
      power: p.power ?? NaN,
      walden: p.walden ?? NaN,
      schreier: p.schreier ?? NaN,
    })),
    factor,
  )
}
export function designTable(bench: Benchmark) {
  return engine.designTable(designList(bench).map(pointInfo), designIndex(bench))
}

export const mapKeys = engine.mapKeys()
export function validMapSettings(tools: Record<string, unknown>) {
  return engine.validMap(tools, families, factors)
}

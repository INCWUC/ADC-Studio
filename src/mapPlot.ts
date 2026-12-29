import * as engine from '../_build/adc-kernel.mjs'
import { papers, type Dimension, type Paper } from './survey'
import { designIndex, designList, performanceOf, scaleValue, type Axis, type Benchmark } from './benchmark'

export const xTitle = (key: Dimension) => (key === 'bw' ? '信号带宽 (Hz · 对数)' : '采样速度 (S/s · 对数)')
export function tick(v: number) {
  if (v < 1 || v >= 1e15) return v.toExponential(2).replace('e+', 'e')
  const k = Math.min(4, Math.floor(Math.log10(v) / 3 + 1e-12))
  return String(+(v / 1000 ** k).toPrecision(4)) + ['', ' k', ' M', ' G', ' T'][k]
}

// The filters change only the front layer. A design outside the Survey
// envelope expands the scale instead of being clamped to a misleading edge.
export function scales(axis: Axis, xAxis: Dimension, W: number, H: number, bench: Benchmark) {
  const { design, factor } = bench
  const zoom = design !== null && bench.view === 'zoom'
  const log = axis === 'power' || axis === 'walden'
  const value = (p: Paper) => scaleValue(p[axis]!, axis)
  const values = papers.map((p) => ({ x: p[xAxis], y: p[axis] === null ? NaN : value(p) }))
  const targets = designList(bench).map((t) => ({
    x: t[xAxis],
    y: scaleValue(performanceOf(t)[axis] ?? NaN, axis),
  }))
  const {
    left: L,
    right: R,
    top: T,
    bottom: B,
    x,
    y,
    x_ticks: xTicks,
    y_ticks: yTicks,
    x_step: xStep,
    samples,
    markers,
    labels,
    status,
  } = engine.surveyPlot(values, targets, {
    width: W,
    height: H,
    log_y: log,
    zoom,
    factor,
    focus: design?.[xAxis] ?? 0,
  })
  const dots = samples.map(({ index, cx, cy }) => ({ p: papers[index], cx, cy }))
  const marker = markers.find((m) => m.index === designIndex(bench)) ?? null
  return { dots, value, log, L, R, T, B, x, y, xTicks, yTicks, xStep, marker, markers, labels, status }
}
export type Dot = ReturnType<typeof scales>['dots'][number]
export const diamond = 'M0 -10L10 0L0 10L-10 0Z'
export const pointInk = ['#c55b08', '#007798', '#7142be', '#b53969', '#167952', '#335fcc']

import { clamp } from './dsp'
import { papers, type Dimension, type Paper } from './survey'
import {
  designIndex,
  designList,
  performanceOf,
  plottable,
  scaleValue,
  type Axis,
  type Benchmark,
} from './benchmark'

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
  const rows = papers.filter((p) => plottable(p[axis], axis) && p[xAxis] > 0)
  const value = (p: Paper) => scaleValue(p[axis]!, axis)
  const transform = (n: number) => (log ? Math.log10(n) : n)
  const center = zoom ? Math.log10(design[xAxis]) : 0
  const radius = Math.log10(factor) * 1.15
  const visible = zoom ? rows.filter((p) => Math.abs(Math.log10(p[xAxis]) - center) <= radius) : rows
  const ys = (visible.length ? visible : rows).map((p) => transform(value(p)))
  const xs = papers.filter((p) => p[xAxis] > 0).map((p) => Math.log10(p[xAxis]))
  const targets = designList(bench).map((point, index) => {
    const v = performanceOf(point)[axis]
    const inside = !zoom || Math.abs(Math.log10(point[xAxis]) - center) <= radius
    if (!zoom) xs.push(Math.log10(point[xAxis]))
    const mark = inside && plottable(v, axis) ? transform(scaleValue(v, axis)) : null
    if (mark !== null) ys.push(mark)
    return { index, point, mark, missing: !plottable(v, axis) }
  })
  const floor = Math.min(...ys),
    ceil = Math.max(...ys)
  const unit = log ? 1 : Math.max(1, Math.ceil((ceil - floor) / 6 / 5) * 5)
  const lo = Math.floor(floor / unit) * unit,
    hi = Math.max(lo + unit, Math.ceil(ceil / unit) * unit)
  const step = log ? Math.max(1, Math.ceil((hi - lo) / 7)) : unit
  const xLo = zoom ? center - radius : Math.floor(Math.min(...xs)),
    xHi = zoom ? center + radius : Math.max(xLo + 1, Math.ceil(Math.max(...xs)))
  const L = W < 470 ? 42 : 55,
    R = W - 21,
    T = 27,
    B = H - 42
  const x = (v: number) => L + clamp((Math.log10(v) - xLo) / (xHi - xLo), 0, 1) * (R - L)
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T)
  const xTicks = zoom
    ? [-1, -0.5, 0, 0.5, 1].map((exp) => design[xAxis] * factor ** exp)
    : Array.from({ length: xHi - xLo + 1 }, (_, i) => 10 ** (i + xLo))
  const xStep = zoom
    ? W < 420
      ? 2
      : 1
    : Math.max(1, Math.ceil(((xHi - xLo) * (W < 470 ? 38 : 48)) / (R - L)))
  const yTicks = Array.from({ length: 1 + Math.floor((hi - lo) / step) }, (_, i) => lo + i * step)
  const dots = visible.map((p) => ({ p, cx: x(p[xAxis]), cy: y(transform(value(p))) }))
  const markers = targets.flatMap(({ index, point, mark }) =>
    mark === null ? [] : [{ index, cx: x(point[xAxis]), cy: y(mark) }],
  )
  const marker = markers.find((m) => m.index === designIndex(bench)) ?? null
  const labels = bench.group ? placeLabels(markers, L, R, T, B) : []
  const status = targets.map((t) => (t.missing ? '缺功耗' : t.mark === null ? '图外' : ''))
  return { dots, value, log, L, R, T, B, x, y, xTicks, yTicks, xStep, marker, markers, labels, status }
}
export type Dot = ReturnType<typeof scales>['dots'][number]
export const diamond = 'M0 -10L10 0L0 10L-10 0Z'
// Label dense PVT points with leaders. Only the badges move, never the
// measurement coordinates. The same placement routine is used for exports.
type Position = { cx: number; cy: number; index: number }
function placeLabels(markers: Position[], left: number, right: number, top: number, bottom: number) {
  const badges: (Position & { x: number; y: number })[] = []
  for (const m of markers) {
    let best = Infinity,
      bx = 0,
      by = 0
    for (let radius = 26; radius <= 150; radius += 21) {
      if (radius > best) break
      for (let i = 0; i < 24; i++) {
        const angle = ((i - 3) * Math.PI) / 12
        const x = m.cx + radius * Math.cos(angle),
          y = m.cy + radius * Math.sin(angle)
        if (x < left + 11 || x > right - 11 || y < top + 11 || y > bottom - 11) continue
        const clash = badges.some((b) => Math.hypot(b.x - x, b.y - y) < 24)
        const covers = markers.some((p) => Math.hypot(p.cx - x, p.cy - y) < 21)
        const cost = radius + (clash ? 500 : 0) + (covers ? 220 : 0) + Math.abs(Math.sin(angle)) * 2
        if (cost < best) {
          bx = x
          by = y
          best = cost
        }
      }
    }
    badges.push({ ...m, x: bx, y: by })
  }
  return badges
}
export const pointInk = ['#c55b08', '#007798', '#7142be', '#b53969', '#167952', '#335fcc']

import { type Drawing, palette } from './figure'
import type { Curve, Density } from './density'
import { short } from './dsp'

export const axisNames = {
  dnl: 'DNL (LSB)',
  inl: 'INL (LSB)',
  transition: 'Transition (LSB)',
  count: 'Hits',
  percent: 'Probability (%)',
}
export function densityPlot(list: Density[], view: Curve, dc: boolean, showIdeal: boolean, narrow = false) {
  const r = list[0],
    n = r.count.length
  const bins = view === 'count' || view === 'percent'
  const x0 = dc ? Math.max(0, Math.min(...list.map((v) => v.first)) - 2) : 0
  const x1 = dc ? Math.min(n - 1, Math.max(...list.map((v) => v.last)) + 2) : n - 1
  const datasets = list.map((v) => v[view])
  if (showIdeal && bins) datasets.push(r.expected.map((v) => (view === 'count' ? v : (100 * v) / r.total)))
  if (showIdeal && view === 'transition')
    datasets.push(r.transition.map((v, k) => (Number.isFinite(v) ? k : NaN)))
  const W = narrow ? 310 : 478,
    H = narrow ? 216 : 210,
    L = 51,
    R = W - 12,
    T = list.length > 1 ? 23 : 13,
    B = H - 34
  const items: Drawing['items'] = []
  type Pt = [number, number]
  const path = (pts: Pt[], color: string, weight = 0.5, dash = '') => {
    items.push({ kind: 'path', pts, color, weight, dash })
  }
  const text = (
    x: number,
    y: number,
    text: string,
    rotate = false,
    align: 'end' | 'middle' | 'start' = 'middle',
  ) => items.push({ kind: 'text', text, x, y, size: 9, align, color: '#233654', rotate })
  let low = 0,
    high = 0
  for (const v of datasets)
    for (const x of v)
      if (Number.isFinite(x)) {
        low = Math.min(low, x)
        high = Math.max(high, x)
      }
  const scale = Math.max(Math.abs(low), high) || 1
  const ymin = bins ? 0 : low < 0 ? -scale * 1.09 : 0,
    ymax = scale * 1.09
  const x = (i: number) => L + ((R - L) * (i - x0 + 0.5)) / (x1 - x0 + 1),
    y = (v: number) => B - ((B - T) * (v - ymin)) / (ymax - ymin)
  const grid = '#d8dfeb'
  for (let i = 0; i <= 4; i++) {
    const v = ymin + ((ymax - ymin) * i) / 4
    path(
      [
        [L, y(v)],
        [R, y(v)],
      ],
      v === 0 ? '#99abc6' : grid,
      0.45,
      '2 2',
    )
    text(
      L - 4,
      y(v) + 3,
      Math.abs(v) >= 1e4
        ? (v / 1000).toFixed(1) + 'k'
        : Math.abs(v) > 99
          ? short(v, 0)
          : Number(v.toPrecision(3)).toString(),
      false,
      'end',
    )
  }
  const ticks = Math.min(narrow ? 4 : 6, x1 - x0)
  for (let i = 0; i <= ticks; i++) {
    const k = Math.round(x0 + ((x1 - x0) * i) / ticks)
    path(
      [
        [x(k), T],
        [x(k), B],
      ],
      grid,
      0.45,
      '2 2',
    )
    text(x(k), B + 12, String(k))
  }
  text(11, (B + T) / 2, axisNames[view], true)
  text((L + R) / 2, H - 5, 'Output code')
  datasets.forEach((v, j) => {
    const ideal = j === list.length
    const color = ideal ? '#e58716' : palette[j]
    if (list.length > 1 && !ideal) {
      const lx = L + (j * (R - L)) / list.length
      path(
        [
          [lx, 10],
          [lx + 15, 10],
        ],
        color,
        1.25,
      )
      text(lx + 19, 13, '#' + (j + 1), false, 'start')
    }
    const stride = Math.ceil((x1 - x0 + 1) / 3200)
    const bar = (view === 'dnl' || bins) && list.length === 1 && !ideal && stride === 1
    const pts: Pt[] = []
    for (let k = x0; k <= x1; k += stride) {
      if (bar) {
        if (Number.isFinite(v[k]) && v[k] !== 0)
          path(
            [
              [x(k), y(0)],
              [x(k), y(v[k])],
            ],
            '#3979ed',
            Math.max(0.32, ((R - L) / (x1 - x0 + 1)) * 0.76),
          )
        continue
      }
      let min = -1,
        max = -1
      for (let i = k; i <= x1 && i < k + stride; i++) {
        if (!Number.isFinite(v[i])) continue
        if (min === -1 || v[i] < v[min]) min = i
        if (max === -1 || v[i] > v[max]) max = i
      }
      if (min === -1) continue
      for (const i of min === max ? [min] : [Math.min(min, max), Math.max(min, max)])
        pts.push([x(i), y(v[i])])
    }
    if (pts.length) path(pts, color, ideal ? 1 : 0.74, ideal ? '3 1.5' : '')
  })
  path(
    [
      [L, T],
      [R, T],
      [R, B],
      [L, B],
      [L, T],
    ],
    '#243852',
    0.65,
  )
  return { drawing: { items, W, H }, L, R, x0, x1, x }
}

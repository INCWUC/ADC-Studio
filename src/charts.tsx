import { extent, plotColors, plot } from '../_build/adc-view.mjs'
import { short } from './dsp'
export const colors = plotColors()
export type Line = { y: ArrayLike<number>; label: string; color?: string }
type Options = {
  lines: Line[]
  xLabel: string
  yLabel: string
  x0?: number
  x1?: number
  min?: number
  max?: number
  d?: number
  bars?: boolean
  points?: boolean
  step?: boolean
  unit?: string
  digits?: number
  log?: boolean
  integerTicks?: boolean
  selected?: number
  onSelect?: (index: number) => void
}
export function minMax(y: ArrayLike<number>) {
  const { low, high } = extent(y)
  return [low, high]
}
export function Plot({
  lines,
  xLabel,
  yLabel,
  x0 = 0,
  x1 = NaN,
  min = NaN,
  max = NaN,
  bars = false,
  unit = '',
  points = false,
  step = false,
  digits = 4,
  log = false,
  integerTicks = false,
  selected = -1,
  onSelect,
}: Options) {
  return plot({
    lines: lines.map(({ y, label, color }) => ({ y, label, color: color ?? '' })),
    xLabel,
    yLabel,
    x0,
    x1,
    min,
    max,
    bars,
    unit,
    points,
    step,
    digits,
    log,
    integerTicks,
    selected,
    onSelect,
  })
}
export function describe(y: ArrayLike<number>, digits = 3) {
  const [lo, hi] = minMax(y)
  return [short(lo, digits), short(hi, digits)].join(' ~ ')
}

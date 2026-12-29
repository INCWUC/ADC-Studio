import { densityGraphic } from '../_build/adc-kernel.mjs'
import type { Curve, Density } from './density'

export const axisNames = {
  dnl: 'DNL (LSB)',
  inl: 'INL (LSB)',
  transition: 'Transition (LSB)',
  count: 'Hits',
  percent: 'Probability (%)',
}
export function densityPlot(list: Density[], view: Curve, dc: boolean, showIdeal: boolean, narrow = false) {
  const plot = densityGraphic(list, view, dc, showIdeal, narrow)
  if (!plot) throw Error('请选择相同位宽的码密度记录。')
  const {
    image: { items, width: W, height: H },
    left: L,
    right: R,
    x0,
    x1,
    x,
  } = plot
  return { drawing: { items, W, H }, L, R, x0, x1, x }
}

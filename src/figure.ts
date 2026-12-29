import * as engine from '../_build/adc-kernel.mjs'
import { type Analysis, dbp } from './dsp'

export function traceOf(a: Analysis, label: string) {
  return {
    label,
    name: a.source.alias || a.source.name,
    df: a.df,
    fs: a.p.fs,
    n: a.p.n,
    osr: a.p.osr,
    last: a.last,
    spectrum: a.spectrum,
    tones: a.tones,
    spur: a.spurBin,
    correction: dbp(a.enbw * a.df),
    sndr: a.sndr,
    win: a.p.win,
  }
}
export type Trace = ReturnType<typeof traceOf> & { color?: string }
export const palette = engine.printPalette()
export type Style = {
  width: number
  height: number
  font: number
  line: number
  mono: boolean
  grid: boolean
  marks: boolean
  zoom: boolean
  left: number
  right: number
  low: number
  high: number
  zoomEnd: number
  psd: boolean
  log: boolean
}
export function initialStyle(t: Trace): Style {
  return engine.printStyle(t.fs, t.osr)
}
export function chartError(t: Trace, o: Style) {
  return engine.chartIssue(t.fs, t.df, o)
}
type Point = [number, number]
type Item =
  | { kind: 'path'; pts: Point[]; color: string; weight: number; dash: string }
  | {
      kind: 'text'
      x: number
      y: number
      text: string
      size: number
      align: 'middle' | 'start' | 'end'
      rotate: boolean
      color: string
    }
export type Drawing = { items: Item[]; W: number; H: number }
export function compose(traces: Trace[], o: Style, screen = false): Drawing {
  const {
    items,
    width: W,
    height: H,
  } = engine.spectrumFigure(
    traces.map((t) => ({ ...t, color: t.color ?? '' })),
    o,
    screen,
  )
  return { items, W, H }
}
// On-screen figures inherit the live palette. File exports always use the print colors.
export const screenPalette = palette.map(engine.screenInk)
export function vectorSVG({ items, W, H }: Drawing, screen = false) {
  return engine.drawSVG(items, W, H, screen)
}
export function vectorPDF({ items, W, H }: Drawing) {
  return new TextEncoder().encode(engine.drawPDF(items, W, H))
}

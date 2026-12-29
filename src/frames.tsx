import { framePanel, frameCsv } from '../_build/adc-view.mjs'
import type { Analysis, Params } from './dsp'
import { baseName } from './files'
// Store only navigation metadata, never spectra or sample buffers. Revisiting
// the same applied settings restores the selected row after export or FIR.
export const reviews = new WeakMap<Params, { p: Params; index: number }>()
export const chosenFrame = new WeakMap<Params, number>()

export function saveFrames(a: Analysis) {
  frameCsv(a, baseName(a.source.name))
}
export function FramePanel({
  a,
  disabled,
  inspect,
}: {
  a: Analysis
  disabled: boolean
  inspect: (i: number) => void
}) {
  return framePanel(
    a,
    baseName(a.source.name),
    disabled,
    chosenFrame.get(a.p) ?? -1,
    (i) => chosenFrame.set(a.p, i),
    inspect,
  )
}

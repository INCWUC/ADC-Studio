import { type Analysis, capturedRate, searchNames, widthFor } from './dsp'
import { spectrumWarnings, reviewTiming, reviewSpectrum } from '../_build/adc-kernel.mjs'

function basicIssues(a: Analysis) {
  const changed = !!a.source.times && Math.abs(a.p.fs / capturedRate(a.source) - 1) > 1e-6
  return spectrumWarnings(a, changed, searchNames[a.search], widthFor(a.p.win))
}

export type Finding = {
  level: 'error' | 'warn' | 'info'
  title: string
  evidence: string
  action: string
  bin?: number
}
const cache = new WeakMap<Analysis, Finding[]>()

export function diagnose(a: Analysis) {
  const prior = cache.get(a)
  if (prior) return prior
  const c = a.source.capture
  const items = c
    ? reviewTiming(c, c.settings.sampling === 'edge' ? c.clock || 'CLK' : '', capturedRate(a.source))
    : []
  items.push(...reviewSpectrum(a, a.p.n, a.p.win, a.source.bits ?? 0))
  cache.set(a, items)
  return items
}
export function issues(a: Analysis) {
  return [
    ...basicIssues(a),
    ...diagnose(a)
      .filter((d) => d.level !== 'info')
      .map((d) => d.title + ' · ' + d.evidence + ' ' + d.action),
  ]
}
export { basicIssues }

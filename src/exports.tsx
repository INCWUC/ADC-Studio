import { version } from '../package.json'
import { exportResult as dispatch, exportPage, analysisReport } from '../_build/adc-view.mjs'
import python from './templates/plot_adc.py'
import matlab from './templates/plot_adc.m'
import verilog from './templates/adc_stimulus.va'
import { type Analysis, capturedRate, windowNames, searchNames } from './dsp'
import css from './templates/report.css'
import { baseName, type Notify } from './ui'
import { metricLabels, issues, captureFields } from './analyzer'
import { diagnose } from './diagnostics'
import { exportPlot } from './spectrum'
import { formatTitle } from './cadence'
export type Kind =
  | 'frames'
  | 'data'
  | 'fft'
  | 'stats'
  | 'tones'
  | 'report'
  | 'python'
  | 'matlab'
  | 'verilog'
  | 'params'

export function report(a: Analysis) {
  return analysisReport(exportData(a))
}
const uniform = new Float64Array()
function exportData(a: Analysis) {
  const s = a.source
  const c = s.capture,
    config = c?.settings
  return {
    a,
    base: baseName(s.name),
    name: s.name,
    alias_name: s.alias ?? '',
    capture: c,
    signal: c?.signal ?? '',
    sampling: c?.method ?? '',
    encoding: {
      bits: s.bits ?? 0,
      mode: config?.mode ?? '',
      twos: !!config?.twos,
      normalizedBy: config?.normalizedBy ?? 1,
      offset: config?.offset ?? 0,
    },
    times: s.times ?? uniform,
    captured_rate: capturedRate(s),
    version,
    notes: issues(a),
    diagnostics: diagnose(a),
    metrics: metricLabels,
    python,
    matlab,
    verilog,
    css,
    synthetic: !!(s.demo || s.example),
    source_format: c ? formatTitle(c.format) : '',
    search_name: searchNames[a.search],
    window_name: windowNames[a.p.win],
    fields: () => captureFields(a),
  }
}
export function exportResult(a: Analysis, kind: Kind) {
  dispatch(exportData(a), kind)
}
export function ExportPage({ a, notify }: { a: Analysis; notify: Notify }) {
  return exportPage(exportData(a), (kind) => exportPlot('export', a, kind, notify), notify)
}

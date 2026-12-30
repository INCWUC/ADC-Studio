import { analyzer, metricCards, takeFields, captureStrip, fftDetails } from '../_build/adc-view.mjs'
import { harmonicTable, spurTable } from '../_build/adc-kernel.mjs'
import { useMemo } from 'react'
import {
  type Analysis,
  type Params,
  type Source,
  analyze,
  valid,
  metricInfo,
  winTypes,
  windowNames,
  sampleTime,
  capturedRate,
  searchNames,
} from './dsp'
import { FramePanel, reviews, chosenFrame } from './frames'
import { BenchmarkShortcut } from './benchmarkView'
import { Spectrum } from './spectrum'
import { basicIssues, issues, diagnose } from './diagnostics'
import { samplingNames, modeNames } from './capture'
import { formatTitle } from './cadence'
import { baseName, type Notify } from './ui'
export const metricLabels = metricInfo.map(([id, label, unit, help]) => ({ id, label, unit, help }))
export function Metrics({ a }: { a: Analysis }) {
  return metricCards(a, metricLabels)
}
export { issues } from './diagnostics'
export const toneRows = (a: Analysis) => harmonicTable(a.tones)
export const spurRows = (a: Analysis) => spurTable(a.spurs)

export function captureFields(a: Analysis): [string, string][] {
  const c = a.source.capture
  if (!c) return []
  return takeFields(
    c,
    a.source.bits ?? 0,
    modeNames[c.settings.mode],
    c.method,
    capturedRate(a.source),
    sampleTime(a.source, a.p.start, a.p.fs),
    sampleTime(a.source, a.p.start + a.x.length - 1, a.p.fs),
  )
}
function CaptureStrip({ a, reimport }: { a: Analysis; reimport: () => void }) {
  const c = a.source.capture!
  return captureStrip(
    c,
    formatTitle(c.format),
    samplingNames[c.settings.sampling],
    !!a.source.localFile,
    reimport,
    () => captureFields(a),
  )
}
function Details({ a, focus }: { a: Analysis; focus: (bin: number, title: string) => void }) {
  return fftDetails({
    a,
    focus,
    file: baseName(a.source.name),
    warnings: basicIssues(a),
    findings: diagnose(a),
    window: windowNames[a.p.win],
    search: searchNames[a.search],
  })
}

type Props = {
  a: Analysis
  setParams: (p: Params) => void
  draft?: Params
  edit: (p: Params) => void
  reimport: () => void
  sources: Source[]
  notify: Notify
  onCompare: (s: Source | undefined) => void
  compare?: Source
}
export function Analyzer({
  a,
  setParams,
  draft,
  edit,
  sources,
  notify,
  onCompare,
  compare,
  reimport,
}: Props) {
  const src = a.source,
    p = draft ?? a.p
  const back = reviews.get(a.p)
  const apply = (params: Params) => {
    if (back && (params.frames ?? 1) === 1) reviews.set(params, back)
    setParams(params)
  }
  const compatible = (s: Source) => Math.abs(a.p.fs - capturedRate(s)) <= 1e-8 * a.p.fs && !valid(s, a.p)
  const other = useMemo(
    () => (compare && compatible(compare) ? analyze(compare, a.p) : undefined),
    [compare, a.p],
  )
  return analyzer({
    a,
    form: {
      ...p,
      frames: p.frames ?? 1,
      search: p.search ?? 'all',
      fin: p.fin ?? NaN,
      dcBins: p.dcBins ?? 0,
      radius: p.radius ?? -1,
    },
    message: valid(src, p),
    length: src.samples.length,
    dirty: !!draft,
    source_osr: src.params.osr,
    back: {
      index: back?.index ?? -1,
      n: back?.p.n ?? 0,
      start: back?.p.start ?? 0,
      frames: back?.p.frames ?? 1,
    },
    warn: issues(a)[0] ?? '',
    notify,
    capture: src.capture && <CaptureStrip a={a} reimport={reimport} />,
    metrics: <Metrics a={a} />,
    shortcut: <BenchmarkShortcut a={a} dirty={!!draft} />,
    detail: (focus) => <Details a={a} focus={focus} />,
    frames: (inspect) => <FramePanel a={a} disabled={!!draft} inspect={inspect} />,
    spectrum: (focus, depth, markers, floor, band) => (
      <Spectrum
        a={a}
        focus={focus}
        depth={depth}
        markers={markers}
        floor={floor}
        band={band}
        compare={other}
        notify={notify}
      />
    ),
    compare: compare ? sources.indexOf(compare) + 1 : 0,
    compared: !!other,
    candidates: () => [
      { value: '0', label: '不叠加' },
      ...sources.flatMap((s, i) =>
        s !== src && compatible(s) ? [{ value: String(i + 1), label: s.alias || s.name }] : [],
      ),
    ],
    choose: (i) => onCompare(sources[i - 1]),
    windows: winTypes.map((w) => ({ value: w, label: windowNames[w] })),
    searches: Object.entries(searchNames).map(([value, label]) => ({ value, label })),
    inspect(index) {
      const avg = back?.p ?? a.p
      const one = { ...avg, frames: 1, start: avg.start + index * avg.n }
      reviews.set(one, { p: avg, index })
      chosenFrame.set(avg, index)
      setParams(one)
      window.scrollTo(0, 0)
    },
    average: () => back && setParams(back.p),
    activate: (frames) => setParams({ ...a.p, frames }),
    patch: (partial) => edit({ ...p, ...partial }),
    analyze: () => apply({ ...p }),
    reset: () => edit(src.params),
    discard: () => edit(a.p),
    seven: () => apply({ ...a.p, win: 'BH7', radius: undefined }),
  })
}

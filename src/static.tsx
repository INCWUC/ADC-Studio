import { useMemo } from 'react'
import { staticPage } from '../_build/adc-view.mjs'
import { recordInfo } from './records'
import type { Analysis, Source } from './dsp'
import {
  density,
  exampleCounts,
  measureCodes,
  densityRows,
  defaultDensity,
  type Curve,
  type Density,
  type DensityOptions,
} from './density'
import { densityPlot } from './densityPlot'
import { vectorPDF, vectorSVG } from './figure'
import { raster } from './paper'
import { workbook } from './workbook'
import { save, saveCSV } from './files'
import type { Notify } from './ui'

type Props = {
  a: Analysis
  linear: boolean
  sources: Source[]
  notify: Notify
  opts: DensityOptions
  change: (p: DensityOptions) => void
  range?: [number, number]
  clear: () => void
}
function draw(list: Density[], view: Curve, dc: boolean, ideal: boolean, narrow: boolean) {
  const { drawing, L, R, x, x0, x1 } = densityPlot(list, view, dc, ideal, narrow)
  return { x0, x1, x, left: L, right: R, width: drawing.W, svg: vectorSVG(drawing, true) }
}
export function StaticPage({ a, linear, sources, notify, opts, change, range, clear }: Props) {
  const source = useMemo(() => recordInfo(a.source, -1), [a.source])
  const records = useMemo(
    () => sources.map((s, i) => (s.demo ? null : recordInfo(s, i))).filter((s) => s !== null),
    [sources],
  )
  return staticPage({
    source,
    sources: records,
    linear,
    opts,
    change,
    defaults: defaultDensity,
    notify,
    clear,
    has_range: !!range,
    start: range?.[0] ?? 0,
    end: range?.[1] ?? source.length,
    draw,
    measure(index, o, start, end, valid) {
      if (index === -2) return density(exampleCounts(o), o)
      const s = index === -1 ? a.source : sources[index]
      return measureCodes(s.samples.subarray(start, end), o, valid)
    },
    async download(kind, base, label, o, list, view, ideal) {
      try {
        const name = base + '_' + view + '.' + kind
        if (kind === 'csv' || kind === 'xlsx') {
          const rows = densityRows(list[0], o, label)
          if (kind === 'csv') saveCSV(name, rows)
          else save(name, workbook(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        } else {
          const { drawing } = densityPlot(list, view, o.mode === 'dc', ideal)
          const code = vectorSVG(drawing)
          if (kind === 'svg') save(name, code, 'image/svg+xml')
          if (kind === 'pdf') save(name, vectorPDF(drawing), 'application/pdf')
          if (kind === 'png')
            save(name, await raster(code, (drawing.W * 25.4) / 72, (drawing.H * 25.4) / 72, 600))
        }
        notify('已导出 ' + kind.toUpperCase())
      } catch {
        notify('导出失败，请减少位宽或改用 CSV。')
      }
    },
  })
}

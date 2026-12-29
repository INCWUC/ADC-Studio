import { useState } from 'react'
import { conditionOverlay, pvtPage } from '../_build/adc-view.mjs'
import { defaults, winTypes, windowNames, type Analysis, type Source } from './dsp'
import { conditionRows, batchTable, pvtExamples, type BatchRow, type Plan } from './measure'
import { type Trace, compose, vectorSVG, screenPalette, initialStyle } from './figure'
import { startJob, useJob } from './jobs'
import { workbook } from './workbook'
import { saveCSV, save } from './files'
import { pvtPoint, type DesignPoint } from './benchmark'
import { PVTBenchmark } from './pvtBenchmark'

export type Batch = { files: File[]; example: boolean; rows: BatchRow[]; plan?: Plan }

function Overlay({
  batch,
  selected,
  publish,
}: {
  batch: Batch
  selected: number[]
  publish: (t: Trace[]) => void
}) {
  return conditionOverlay({
    batch,
    selected,
    publish,
    colors: screenPalette,
    read: (file, plan, label, done, warn) =>
      startJob(
        { type: 'read', file, plan, label },
        (m) => {
          if (m.type === 'trace') done(m.trace)
        },
        warn,
      ),
    draw(lines) {
      const style = { ...initialStyle(lines[0]), width: 161, height: 71, font: 9, line: 0.45, marks: false }
      return vectorSVG(compose(lines, style, true), true)
    },
  })
}
type Props = {
  a: Analysis
  add: (s: Source) => void
  publish: (t: Trace[]) => void
  open: () => void
  pending?: File[]
  consumed: () => void
}
const windows = winTypes.map((value) => ({ value, label: windowNames[value] }))
export function PVTPage({ a, add, publish, open, pending, consumed }: Props) {
  const batchJob = useJob(),
    single = useJob()
  const [points, stagePoints] = useState<DesignPoint[] | null>(null)
  const c = a.source.capture
  return pvtPage({
    a,
    active: c ? [a.source.alias || a.source.name, c.signal, c.method].join(' · ') : '',
    has_template: !!c,
    defaults,
    windows,
    pending,
    consumed,
    example: pvtExamples,
    normalize: conditionRows,
    open,
    start(files, params, automatic, template, append, done) {
      const options = { params, automatic, template: template && c ? { capture: c, params: a.p } : undefined }
      batchJob.run({ type: 'batch', files, options }, (m) => {
        if (m.type === 'row') append(m.row, m.plan)
        if (m.type === 'done') done()
      })
    },
    stop() {
      batchJob.cancel()
      batchJob.warn('')
    },
    stop_single() {
      single.cancel()
      single.warn('')
    },
    busy: batchJob.busy,
    reading: single.busy,
    error: batchJob.error || single.error,
    read(file, plan, example) {
      single.run({ type: 'read', file, plan }, (m) => {
        if (m.type === 'loaded') add({ ...m.source, localFile: file, example })
      })
    },
    download(batch, limits, excel) {
      const table = batchTable(batch.rows, limits, batch.plan)
      if (excel)
        save(
          'ADC-PVT.xlsx',
          workbook(table),
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
      else saveCSV('ADC-PVT.csv', table)
    },
    overlay: (batch, selected) => <Overlay batch={batch} selected={selected} publish={publish} />,
    to_map: (batch, indices) =>
      stagePoints(indices.map((i) => pvtPoint(batch.rows[i], batch.plan!, batch.example))),
    benchmark: points && <PVTBenchmark points={points} close={() => stagePoints(null)} />,
  })
}

import { Crosshair } from 'lucide-react'
import { benchmarkShortcut, designEditor, designSummary } from '../_build/adc-view.mjs'
import type { Analysis } from './dsp'
import { Modal, prepareTool, useToolState } from './ui'
import type { Paper } from './survey'
import {
  axisLabels,
  appendDesigns,
  designList,
  designIndex,
  editDesignPoint,
  maxDesigns,
  designLetter,
  distribution,
  emptyBenchmark,
  factors,
  spectrumPoint,
  pointInfo,
  restorePoint,
  type Axis,
  type Benchmark,
  type DesignPoint,
} from './benchmark'

export function BenchmarkShortcut({ a, dirty }: { a: Analysis; dirty: boolean }) {
  return benchmarkShortcut(dirty, (close) => <SendToMap a={a} close={close} />)
}
export function openBenchmark(bench: Benchmark) {
  prepareTool<Benchmark>(
    'map-benchmark',
    () => emptyBenchmark,
    () => bench,
  )
  prepareTool(
    'map-page',
    () => 1,
    () => 1,
  )
  prepareTool(
    'map-sort',
    () => 'year',
    () => 'nearest',
  )
  prepareTool(
    'map-y',
    () => 'sndr',
    () => 'sndr',
  )
  location.hash = 'map'
}
function SendToMap({ a, close }: { a: Analysis; close: () => void }) {
  const [bench] = useToolState('map-benchmark', emptyBenchmark)
  const count = designList(bench).length
  const send = (point: DesignPoint, append: boolean) => {
    const next =
      bench.design && !append
        ? editDesignPoint(bench, designIndex(bench), point)
        : appendDesigns(bench, [point], 0)
    close()
    openBenchmark({ ...next, view: 'zoom' })
  }
  return (
    <DesignEditor
      a={a}
      current={null}
      replacing={bench.design?.name}
      suggested={count ? '设计 ' + designLetter(count < maxDesigns ? count : designIndex(bench)) : undefined}
      close={close}
      append={bench.design && count < maxDesigns ? (point) => send(point, true) : undefined}
      apply={(point) => {
        if (point) send(point, false)
      }}
    />
  )
}
export function DesignEditor({
  a,
  current,
  apply,
  close,
  replacing,
  suggested,
  append,
}: {
  a: Analysis
  current: DesignPoint | null
  apply: (d: DesignPoint | null) => void
  close: () => void
  replacing?: string
  suggested?: string
  append?: (d: DesignPoint) => void
}) {
  const spectrum = spectrumPoint(a)
  if (suggested) spectrum.name = suggested

  const content = designEditor({
    spectrum: pointInfo(spectrum),
    current: current ? pointInfo(current) : undefined,
    replacing: replacing ?? '',
    append: !!append,
    close,
    remove: () => apply(null),
    save: (p, extra) => {
      const d = restorePoint(p)
      if (extra && append) append(d)
      else apply(d)
    },
  })
  return (
    <Modal title="我的 ADC" icon={<Crosshair />} close={close} usage="benchmark">
      {content}
    </Modal>
  )
}
export function DesignSummary({
  bench,
  peers,
  axis,
  update,
  edit,
}: {
  bench: Benchmark
  peers: Paper[]
  axis: Axis
  update: (value: Benchmark) => void
  edit: () => void
}) {
  const { median, count } = distribution(peers, axis)
  return designSummary({
    point: pointInfo(bench.design!),
    axis,
    reference: bench.group ? designIndex(bench) : -1,
    count,
    median: median ?? NaN,
    label: axis === 'sndr' ? 'SNDR' : axisLabels[axis].split(' ')[0],
    view: bench.view,
    factor: bench.factor,
    factors,
    edit,
    update: (view, factor) => update({ ...bench, view, factor }),
  })
}

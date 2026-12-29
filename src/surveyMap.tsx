import { rangeFilter, familyFilters, surveyMap } from '../_build/adc-view.mjs'
import { saveCSV, type Notify } from './ui'
import { PointStrip } from './designCompare'
import { DesignSummary } from './benchmarkView'
import {
  type Benchmark,
  axes,
  axisLabels,
  benchmarkRows,
  designIndex,
  designList,
  designTable,
  selectDesign,
  pointInfo,
} from './benchmark'
import { pointInk, scales } from './mapPlot'
import { exportMap } from './mapExport'
import {
  color,
  description,
  families,
  papers,
  dimensions,
  interval,
  type Bounds,
  type Dimension,
  type Family,
  type Paper,
} from './survey'

type Ranges = Record<Dimension, Bounds>

function RangeFilter({
  dimension,
  value,
  change,
}: {
  dimension: Dimension
  value: Bounds
  change: (r: Bounds) => void
}) {
  return rangeFilter(dimension, value, !!value.custom, (range, custom) =>
    change(custom ? { ...range, custom: true } : range),
  )
}
export function RangeFilters({ ranges, update }: { ranges: Ranges; update: (v: Ranges) => void }) {
  return (
    <div className="survey-ranges">
      {dimensions.map((d) => (
        <RangeFilter
          key={d}
          dimension={d}
          value={ranges[d]}
          change={(value) => update({ ...ranges, [d]: value })}
        />
      ))}
    </div>
  )
}
export const familyOptions = families.map((name) => ({
  name,
  description: description(name),
  ink: color(name),
}))
export function FamilyFilters({
  active,
  select,
  all,
  match,
}: {
  active: Family[]
  select: (v: Family[]) => void
  all: boolean
  match: (v: boolean) => void
}) {
  return familyFilters(familyOptions, active, select, all, match)
}

const axisOptions = axes.map((value) => ({ value, label: axisLabels[value] }))
export function Scatter({
  list,
  active,
  ranges,
  show,
  bench,
  peers,
  edit,
  add,
  update,
  notify,
}: {
  bench: Benchmark
  peers: Paper[]
  edit: () => void
  add: () => void
  update: (b: Benchmark) => void
  notify: Notify
  list: Paper[]
  active: Family[]
  ranges: Ranges
  show: (p: Paper) => void
}) {
  const select = (i: number) => {
    if (i !== designIndex(bench)) update(selectDesign(bench, i))
  }
  return surveyMap({
    list,
    active,
    show,
    total: papers.length,
    speed: interval(ranges.fs),
    bandwidth: interval(ranges.bw),
    points: designList(bench).map(pointInfo),
    reference: designIndex(bench),
    focus: bench.design,
    factor: bench.factor,
    peers: peers.length,
    axes: axisOptions,
    colors: pointInk,
    families: familyOptions,
    token: bench,
    style(axis, xAxis, w, h) {
      const { L: left, R: right, T: top, B: bottom, ...rest } = scales(axis, xAxis, w, h, bench)
      return { ...rest, left, right, top, bottom }
    },
    export_file(kind, axis, xAxis, filtered) {
      if (kind === 'design') saveCSV('ADC_designs.csv', designTable(bench))
      else if (kind === 'peers') {
        if (bench.design) saveCSV('ADC_benchmark.csv', benchmarkRows(bench.design, peers, bench.factor))
      } else
        exportMap({ axis, xAxis, list, active, bench, band: interval(ranges[xAxis]), filtered }, kind, notify)
    },
    edit,
    add,
    select,
    strip: (axis, status) => <PointStrip bench={bench} axis={axis} status={status} select={select} />,
    summary: (axis) => <DesignSummary bench={bench} peers={peers} axis={axis} update={update} edit={edit} />,
  })
}

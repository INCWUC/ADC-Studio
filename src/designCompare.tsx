import { pointStrip, designCompare } from '../_build/adc-view.mjs'
import { saveCSV } from './files'
import {
  designList,
  designIndex,
  designTable,
  selectDesign,
  pointInfo,
  type Benchmark,
  type Axis,
} from './benchmark'
import { pointInk } from './mapPlot'
function group(bench: Benchmark, select: (i: number) => void) {
  return { points: designList(bench).map(pointInfo), reference: designIndex(bench), colors: pointInk, select }
}
export function PointStrip({
  bench,
  axis,
  status,
  select,
}: {
  bench: Benchmark
  axis: Axis
  status: string[]
  select: (i: number) => void
}) {
  return pointStrip(group(bench, select), axis, status)
}
export function DesignCompare({
  bench,
  update,
  edit,
}: {
  bench: Benchmark
  update: (b: Benchmark) => void
  edit: (index: number) => void
}) {
  return designCompare(
    group(bench, (i) => update(selectDesign(bench, i))),
    edit,
    () => saveCSV('ADC_designs.csv', designTable(bench)),
  )
}

import { ChartScatter } from 'lucide-react'
import { pvtDesigns } from '../_build/adc-view.mjs'
import { Modal, useToolState } from './ui'
import {
  appendDesigns,
  designList,
  emptyBenchmark,
  pointInfo,
  restorePoint,
  type DesignPoint,
} from './benchmark'
import { openBenchmark } from './benchmarkView'
export function PVTBenchmark({ points, close }: { points: DesignPoint[]; close: () => void }) {
  const [bench] = useToolState('map-benchmark', emptyBenchmark)
  const body = pvtDesigns(
    points.map(pointInfo),
    designList(bench).length,
    (group, index, replace) => {
      const start = replace ? { ...emptyBenchmark, factor: bench.factor } : bench
      const next = appendDesigns(start, group.map(restorePoint), index)
      close()
      openBenchmark({ ...next, view: 'zoom' })
    },
    close,
  )
  return (
    <Modal title="工况对标" usage="pvtBenchmark" icon={<ChartScatter />} close={close} wide>
      {body}
    </Modal>
  )
}

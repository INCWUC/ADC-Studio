import { type Notify, prepareTool, useToolState } from './ui'
import { ntfSource } from './models'
import { type Source, analyze } from './dsp'
import { exportPlot } from './spectrum'
import { ntfDesigner, loopGrid } from '../_build/adc-view.mjs'
import { useScanDriver } from './loopScan'
import { defaultSar } from './sarCore'
import { defaultLoop, ntfExperiment, simulateLoop, uiLoop } from './nsLoop'
import { NsLab } from './nsLab'
type Props = {
  id: string
  notify: Notify
  add: (s: Source, destination?: string) => void
  current: ReturnType<typeof analyze>
}

function NTF({ notify, add }: Props) {
  return ntfDesigner({
    measure(samples, bits, osr, order) {
      const s = ntfSource(samples, bits, osr, order)
      return analyze(s, s.params)
    },
    add: (a) => add(a.source),
    download: (a) => exportPlot('custom-ntf', a, 'png', notify),
    send(r, bits, osr, stim) {
      prepareTool('ns-design', defaultLoop, () => ntfExperiment(r, bits, osr, stim))
      location.hash = 'ns'
    },
    notify,
  })
}

function Sweep({ add }: Props) {
  const [design, set] = useToolState('ns-design', defaultLoop)
  const [sar] = useToolState('sar-lab', defaultSar)
  const driver = useScanDriver(design, sar, (p) => {
    set(p)
    location.hash = 'ns'
  })
  return loopGrid(
    driver,
    (p) => set(uiLoop(p)),
    (p) => add(simulateLoop(uiLoop(p), sar).source),
  )
}

export function StudioTools(p: Props) {
  if (p.id === 'ntf') return <NTF {...p} />
  if (p.id === 'sweep') return <Sweep {...p} />
  return <NsLab {...p} noise={p.id === 'error'} />
}

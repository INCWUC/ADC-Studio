import { compareSar } from '../_build/adc-kernel.mjs'
import {
  sarLab,
  sarSettings,
  sarArray,
  sarConversion,
  sarRedundancy,
  yieldPage,
} from '../_build/adc-view.mjs'
import { defaultLoop, type LoopConfig } from './nsLoop'
import { CircuitBoard } from 'lucide-react'
import { type Analysis, type Source } from './dsp'
import { prepareTool, save, Modal, type Notify } from './ui'
import { DesignTools } from './design'
import { buildSar, checkSar, defaultSar, spectreSar, sarStream, type SarConfig } from './sarCore'
import { type Props, messageOf } from './sarWidgets'
import { SwitchPage } from './switchPage'
import { CalibrationPage } from './calibrationPage'
import { workbookSheet } from './workbook'

function Settings({ c, commit, close }: { c: SarConfig; commit: (d: SarConfig) => void; close: () => void }) {
  const view = sarSettings({
    c,
    commit,
    close,
    defaults: defaultSar,
    save: (d) =>
      save(
        'SAR_design.json',
        JSON.stringify({ schema: 'adc-sar-1', design: d }, null, 2),
        'application/json',
      ),
    async load(f, replace, warn) {
      try {
        const j = JSON.parse(await f.text())
        if (j.schema !== 'adc-sar-1') throw Error('请选择 SAR_design.json。')
        replace(checkSar(j.design))
      } catch (e) {
        warn(messageOf(e))
      }
    },
  })
  return (
    <Modal title="共享 SAR 设计" usage="design" close={close} wide icon={<CircuitBoard />}>
      {view}
    </Modal>
  )
}

function ArrayPage({ a, patch }: Props) {
  return sarArray(a, patch, () => save('SAR_CDAC.scs', spectreSar(a)))
}
function Conversion({ a, patch, add }: Props) {
  return sarConversion(a, patch, () => add(sarStream(a).source))
}
function Redundancy({ a, patch }: Props) {
  return sarRedundancy(a, patch, compareSar)
}
function YieldPage({ a, patch }: Props) {
  return yieldPage(
    a,
    patch,
    (sheet) =>
      save(
        'SAR_yield.xlsx',
        workbookSheet(sheet),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      ),
    (seed) => {
      patch({ seed })
      location.hash = 'cdac'
    },
  )
}
export function SarLab({
  id,
  analysis,
  notify,
  add,
}: {
  id: string
  analysis: Analysis
  notify: Notify
  add: (s: Source) => void
}) {
  const pages: Record<string, React.ComponentType<Props>> = {
    cdac: ArrayPage,
    sar: Conversion,
    switching: SwitchPage,
    redundancy: Redundancy,
    yield: YieldPage,
    calibration: CalibrationPage,
  }
  const Page = pages[id]
  return sarLab({
    id,
    initial: defaultSar(),
    build: buildSar,
    classic: <DesignTools id={id} a={analysis} notify={notify} add={add} />,
    page: (a, patch) => <Page {...{ a, patch, notify, add }} />,
    editor: (c, commit, close) => <Settings {...{ c, commit, close }} />,
    simulate() {
      prepareTool<LoopConfig>('ns-design', defaultLoop, (p) => ({
        ...p,
        shared: true,
        omit: [],
        output: 'nominal',
      }))
      location.hash = 'ns'
    },
  })
}

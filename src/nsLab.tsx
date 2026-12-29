import { loopLab } from '../_build/adc-view.mjs'
import { analyze, type Source } from './dsp'
import { useToolState, Modal, type Notify } from './ui'
import { exportPlot } from './spectrum'
import { startJob } from './jobs'
import { defaultSar } from './sarCore'
import { useScanDriver } from './loopScan'
import { readLoopDesign, matchRecord, nativeLoop, uiLoop, checkLoop, defaultLoop } from './nsLoop'

export function NsLab({
  add,
  notify,
  noise,
  current,
}: {
  add: (s: Source, destination?: string) => void
  notify: Notify
  noise: boolean
  current: ReturnType<typeof analyze>
}) {
  const [p, set] = useToolState('ns-design', defaultLoop)
  const [sar, setSar] = useToolState('sar-lab', defaultSar)
  const driver = useScanDriver(p, sar, (v) => set(checkLoop(v)))
  return loopLab({
    driver,
    noise,
    current,
    available: current.source.samples.length - current.p.start,
    name: current.source.alias || current.source.name,
    launch: (compare, done, fail) =>
      startJob(
        { type: 'loop', p, sar, compare },
        (e) => {
          if (e.type === 'experiment') {
            const { run } = e.result
            done({ original: e.result, run: { ...run, samples: run.source.samples } })
          }
        },
        fail,
      ),
    analyze({ run, reference }) {
      const data = analyze(run.source, run.source.params)
      try {
        const other = reference ? analyze(reference, reference.params) : matchRecord(run, current)
        return { data, other, name: other.source.alias || other.source.name, reason: '' }
      } catch (e) {
        return { data, name: '', reason: (e as Error).message }
      }
    },
    save_config: uiLoop,
    async load(file, done, failed) {
      try {
        const { config, sar } = readLoopDesign(await file.text())
        done({ config: nativeLoop(config), sar })
      } catch (e) {
        failed(e instanceof SyntaxError ? '无法解析 JSON。请核对设计文件。' : (e as Error).message)
      }
    },
    array: setSar,
    modal: (close, children) => (
      <Modal title="载入闭环设计" usage="load" close={close}>
        {children}
      </Modal>
    ),
    add: (a, id) => add(a.source, id),
    download: (a) => exportPlot('loop', a, 'png', notify),
    notify,
  })
}

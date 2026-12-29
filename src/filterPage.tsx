import { filterPage } from '../_build/adc-view.mjs'
import { chosenFrame } from './frames'
import { type Analysis, analyze, sampleTime, type Source } from './dsp'
import { firDefault } from './fir'
import { useJob } from './jobs'
import { Spectrum } from './spectrum'
import { baseName, numericCSV, type Notify } from './ui'

const noTime = new Float64Array()
export function FilterPage({
  a: average,
  notify,
  add,
}: {
  a: Analysis
  notify: Notify
  add: (s: Source, destination?: string) => void
}) {
  const job = useJob()
  return filterPage({
    average,
    defaults: firDefault,
    initial: chosenFrame.get(average.p) ?? 0,
    times: average.source.times ?? noTime,
    error: job.error,
    clear: () => job.warn(''),
    select: (i) => analyze(average.source, { ...average.p, start: average.segments[i].start, frames: 1 }),
    run(p, a, frame, fin, done) {
      const { fs, win, nh, start, n } = a.p
      const name =
        frame >= 0
          ? (a.source.alias || a.source.name).replace(/\.[^/.]+$/, '') + '_F' + (frame + 1) + '.csv'
          : a.source.name
      job.run(
        {
          type: 'fir',
          input: { p, x: a.x.subarray(0, n), fs, win, nh, fin, name, start: sampleTime(a.source, start, fs) },
        },
        (event) => {
          if (event.type === 'filtered') done(event.result)
        },
      )
      return job.cancel
    },
    draw: (a) => (
      <Spectrum a={a} id="filtered" notify={notify} band={false} markers={false} floor={false} depth={180} />
    ),
    publish: (a, wave) => add(a.source, wave ? 'wave' : undefined),
    save: (v) =>
      numericCSV(
        baseName(v.source.name) + '.csv',
        'time_s,normalized',
        v.p.n,
        (i) => v.source.times![i] + ',' + v.x[i],
      ),
  })
}

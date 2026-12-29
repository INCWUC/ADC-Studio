import { useMemo, useState } from 'react'
import { delayPage } from '../_build/adc-view.mjs'
import { defaults, type Analysis, type Source } from './dsp'
import { parseWaveText } from './cadence'
import { describe, extract } from './capture'
import { delayExample, type Input, type DelayResult } from './measure'
import { useJob } from './jobs'
import { baseName } from './files'
function demoInput(): Input {
  const text = delayExample(),
    name = 'SAR_EOC_settling.csv'
  const file = new File([text], name, { type: 'text/csv' })
  const data = parseWaveText(text, 'auto', name),
    info = describe(data, defaults)
  const src = extract(data, info, info.initial, defaults).source
  return { file, example: true, plan: { capture: src.capture!, params: src.params } }
}

type Props = { a: Analysis; add: (s: Source) => void; open: (again: boolean) => void }
export function DelayPage({ a, add, open }: Props) {
  const c = a.source.capture,
    file = a.source.localFile
  const available = !!(file && c && c.settings.sampling !== 'rows')
  const [demo, example] = useState(!available)
  const input = useMemo<Input>(
    () =>
      demo || !available
        ? demoInput()
        : { file: file!, plan: { capture: c!, params: a.p }, example: a.source.example },
    [a, demo],
  )

  return (
    <Sweep
      key={demo ? 'demo' : 'active'}
      input={input}
      add={add}
      open={open}
      available={available}
      hasFile={!!file}
      demo={demo}
      toggle={() => example(!demo)}
    />
  )
}
function normalized(result: DelayResult) {
  return {
    window: result.window,
    rows: result.rows.map((r) => ({
      phase: r.phase,
      reason: r.reason ?? '',
      peak: r.peak ?? -1,
      sndr: r.sndr ?? NaN,
      enob: r.enob ?? NaN,
      sfdr: r.sfdr ?? NaN,
      near: r.near ?? -1,
      changed: r.changed ?? NaN,
      transitions: r.transitions ?? -1,
    })),
  }
}
function Sweep({
  input,
  add,
  open,
  available,
  hasFile,
  demo,
  toggle,
}: Omit<Props, 'a'> & {
  input: Input
  available: boolean
  hasFile: boolean
  demo: boolean
  toggle: () => void
}) {
  const job = useJob()
  const { capture: c, params: plan } = input.plan
  const s = c.settings,
    edge = s.sampling === 'edge'
  const request = (n: number) => ({ ...input, plan: { ...input.plan, params: { ...plan, n } } })
  return delayPage(
    {
      file_name: input.file.name,
      name: baseName(input.file.name),
      example: !!input.example,
      description: c.method,
      digital: s.mode !== 'diff' && s.mode !== 'volt',
      edge,
      count: c.count,
      period: c.minPeriod / (edge ? s.stride : 1),
      frames: plan.frames ?? 1,
      plan,
      busy: job.busy,
      error: job.error,
      cancel() {
        job.cancel()
        job.warn('')
      },
      run(n, opts, progress, done) {
        job.run({ type: 'sweep', input: request(n), opts }, (m) => {
          if (m.type === 'progress') progress(m.done)
          if (m.type === 'swept') done(normalized(m.result))
        })
      },
      apply(n, phase) {
        job.run({ type: 'apply', input: request(n), phase }, (m) => {
          if (m.type === 'loaded') add({ ...m.source, localFile: input.file, example: input.example })
        })
      },
    },
    available,
    hasFile,
    demo,
    toggle,
    open,
  )
}

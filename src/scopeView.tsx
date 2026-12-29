import { useMemo } from 'react'
import { timeScope } from '../_build/adc-view.mjs'
import { type Analysis, type Source, valid, defaults } from './dsp'
import { describe, extract } from './capture'
import { parseWaveText } from './cadence'
import { delayExample } from './measure'
import { startJob } from './jobs'
import { outputLane, scopeLane, type Lane } from './scope'
import { baseName } from './ui'
function demo() {
  const text = delayExample(),
    name = 'SAR_EOC_settling.csv'
  const d = parseWaveText(text, 'auto', name),
    i = describe(d, defaults)
  const s = extract(d, i, { ...i.initial, phaseSec: 50e-9 }, defaults).source
  return { ...s, localFile: new File([text], name), example: true }
}
type Props = {
  a: Analysis
  add: (s: Source) => void
  apply: (start: number, end: number, page: string) => void
}

const display = (l: Lane) => ({ id: l.id, name: l.name, bus: l.bus, unit: l.unit, lane: scopeLane(l) })
export function ScopePage({ a, add, apply }: Props) {
  const { source: s, p } = a
  const c = s.capture,
    file = s.localFile
  const output = useMemo(() => display(outputLane(s, p.fs)), [s, p.fs])
  return timeScope({
    source: s,
    output,
    fs: p.fs,
    start: p.start,
    bits: s.bits ?? 0,
    edge: c?.settings.sampling === 'edge',
    signal: c?.signal || 'ADC 输出',
    sampling: c?.method || '均匀采样',
    name: baseName(s.name),
    has_file: !!(file && c),
    read: (done, fail) =>
      file && c
        ? startJob(
            { type: 'scope', file, plan: { params: p, capture: c } },
            (m) => {
              if (m.type === 'lanes') done(m.lanes.map(display))
            },
            fail,
          )
        : () => {},
    demo: () => add(demo()),
    valid: (start, n) => valid(s, { ...p, start, n, frames: 1 }),
    apply,
  })
}

import {
  samplingPage,
  budgetPage as Budget,
  powerPage as Power,
  successivePage as Successive,
  cdacPage,
} from '../_build/adc-view.mjs'
import { type Analysis, type Source, analyze } from './dsp'
import { cdacStream } from './models'
import type { Notify } from './ui'
type Props = { id: string; a: Analysis; notify: Notify; add: (s: Source) => void }
function evaluate(transfer: Float64Array, bits: number) {
  const source = cdacStream(transfer, bits)
  const { sndr, sfdr, enob } = analyze(source, source.params)
  return { source, sndr, sfdr, enob }
}
function CDAC({ add }: Pick<Props, 'add'>) {
  return cdacPage(evaluate, add)
}
function Sampling({ a, notify }: Pick<Props, 'a' | 'notify'>) {
  return samplingPage(a.p.fs, a.p.n, a.tones[0].freq, notify)
}
export function DesignTools({ id, a, notify, add }: Props) {
  if (id === 'sampling') return <Sampling a={a} notify={notify} />
  if (id === 'budget') return <Budget />
  if (id === 'cdac') return <CDAC add={add} />
  if (id === 'sar') return <Successive />
  return <Power />
}

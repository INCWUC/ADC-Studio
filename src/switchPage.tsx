import { alignment, switchPage } from '../_build/adc-view.mjs'
import { strategies } from './sarCore'
import { patternItems, alignTrace, type SwitchStep } from './sarSwitch'
import { type Props, useInputFile, messageOf } from './sarWidgets'

const labels = strategies.map(([value, label]) => ({ value, label }))
const actions = patternItems.map(([value, label]) => ({ value, label }))

function Alignment({ rows }: { rows: SwitchStep[] }) {
  const input = useInputFile('sar-alignment')
  const d = input.data
  const cols =
    d?.cols.flatMap((c, i) => (c.kind === 'time' ? [] : [{ value: String(i), label: c.name }])) ?? []
  return alignment(
    rows,
    cols,
    !!d,
    (changed) => input.picker('导入顶板波形', changed),
    (s) => {
      if (!d) return { measured: [], error: '' }
      try {
        const measured = alignTrace(d, s, rows.length).map((r) => ({ ...r, decision: r.decision ?? -1 }))
        return { measured, error: '' }
      } catch (e) {
        return { measured: [], error: messageOf(e) }
      }
    },
  )
}
export function SwitchPage({ a, patch }: Props) {
  return switchPage({ a, patch, labels, actions, alignment: (rows) => <Alignment rows={rows} /> })
}

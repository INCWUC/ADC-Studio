import { waveFile } from '../_build/adc-view.mjs'
import type { Source } from './dsp'
import { Field, NumberBox, useToolState, type Notify } from './ui'
import { readWave } from './cadence'
import { type Network, type SarConfig } from './sarCore'

export type Props = {
  a: Network
  patch: (p: Partial<SarConfig>) => void
  notify: Notify
  add: (s: Source) => void
}
export function box(
  label: string,
  value: number,
  change: (v: number) => void,
  min: number,
  max: number,
  unit = '',
  int = false,
) {
  return (
    <Field label={label}>
      <NumberBox
        label={label}
        min={min}
        max={max}
        value={value}
        change={change}
        unit={unit}
        step={int ? 1 : 'any'}
      />
    </Field>
  )
}

export function useInputFile(key: string) {
  const [file, set] = useToolState<File | null>(key, null)
  const result = waveFile(
    file ?? undefined,
    (next) => set(next ?? null),
    (current, done, fail) => {
      readWave(current, 'auto', () => {})
        .then(done)
        .catch((e) => fail(messageOf(e)))
    },
  )
  return { file, ...result }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '参数无法使用。')

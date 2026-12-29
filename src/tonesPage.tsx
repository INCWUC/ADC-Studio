import { tonesPage } from '../_build/adc-view.mjs'
import type { Analysis, Source } from './dsp'
import { toneDefault, twoTone } from './tones'
import { baseName, type Notify } from './ui'
import { Spectrum } from './spectrum'

export function TonesPage({
  a,
  add,
  notify,
}: {
  a: Analysis
  add: (s: Source, dest: string) => void
  notify: Notify
}) {
  return tonesPage(
    a,
    baseName(a.source.name),
    toneDefault,
    () => add(twoTone(), 'tones'),
    (multi, band, focus) => (
      <Spectrum
        id="multi"
        a={a}
        multi={multi}
        band={band}
        focus={focus}
        markers={false}
        floor={false}
        notify={notify}
      />
    ),
  )
}

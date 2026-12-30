import { Layers } from 'lucide-react'
import { recordManager } from '../_build/adc-view.mjs'
import type { Source } from './dsp'
import { Modal, baseName } from './ui'

// A selection retains only small tokens. Removing a record releases its
// waveform, and a rename keeps the token without copying the buffers.
const ids = new WeakMap<Source, symbol>()
export function token(s: Source) {
  if (!ids.has(s)) ids.set(s, Symbol())
  return ids.get(s)!
}
export function recordInfo(s: Source, index: number) {
  return {
    token: token(s),
    index,
    label: s.alias || s.name,
    name: baseName(s.name),
    bits: s.bits || 0,
    demo: !!s.demo,
    length: s.samples.length,
  }
}
export function renamed(s: Source, alias: string) {
  const next = { ...s, alias: alias || undefined }
  ids.set(next, token(s))
  return next
}
export function RecordsDialog({
  records,
  active,
  pending,
  close,
  pick,
  remove,
  rename,
  backup,
}: {
  records: Source[]
  active: Source
  pending?: Source
  close: () => void
  pick: (s: Source) => void
  remove: (s?: Source) => void
  rename: (s: Source, alias: string) => void
  backup: () => void
}) {
  const content = recordManager({
    records,
    active,
    pending,
    close,
    pick,
    remove,
    rename,
    backup() {
      try {
        backup()
        return ''
      } catch (e) {
        return (e as Error).message
      }
    },
  })
  return (
    <Modal
      title={pending ? '选择要替换的数据' : '管理会话数据'}
      usage="records"
      close={close}
      wide
      icon={<Layers />}
    >
      {content}
    </Modal>
  )
}

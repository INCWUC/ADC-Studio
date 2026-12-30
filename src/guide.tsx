import { BookOpen } from 'lucide-react'
import { version } from '../package.json'
import { helpGuide } from '../_build/adc-view.mjs'
import sections from '../data/guide.json'
import { Modal } from './ui'

declare const STUDIO_LICENSES: string
export function Help({ close }: { close: () => void }) {
  const body = helpGuide(sections, version, STUDIO_LICENSES)
  return (
    <Modal title="使用指南" close={close} wide icon={<BookOpen />}>
      {body}
    </Modal>
  )
}

import guides from '../data/manuals.json'
import { manualBody } from '../_build/adc-view.mjs'
import type { ToolId } from './nav'
export type WindowId = keyof typeof guides.windows
export type ManualId = ToolId | WindowId
const manuals = { ...guides.tools, ...guides.windows }
const { loop, ...sections } = guides.chapters
const chapters: Partial<Record<ManualId, typeof loop>> = { ...sections, ns: loop, error: loop }
export function ManualBody({ topic, view }: { topic: ManualId; view: string }) {
  return manualBody(manuals[topic], chapters[topic] ?? [], view)
}

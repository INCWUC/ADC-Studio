import * as view from '../_build/adc-view.mjs'
import React, { useEffect, useRef, useState } from 'react'
import { BookOpen, SlidersHorizontal } from 'lucide-react'
import { ManualBody, type ManualId, type WindowId } from './manuals'
import { metric } from './dsp'
import {
  projectKeys as listKeys,
  prepareTool,
  loadTools,
  savedTools,
  toolState,
} from '../_build/adc-view.mjs'

export { prepareTool, loadTools, savedTools }
export const projectKeys = listKeys(false)
type Child = React.ReactNode
export type Notify = (s: string) => void

export function useToolState<T>(
  key: string,
  initial: T | (() => T),
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const { value, set } = toolState<T>(
    key,
    typeof initial === 'function' ? (initial as () => T) : () => initial,
  )
  return [value, set]
}

export function IconBtn({
  label,
  children,
  action,
  cls = '',
  disabled = false,
}: {
  label: string
  children: Child
  action: () => void
  cls?: string
  disabled?: boolean
}) {
  return view.iconButton(label, children, action, cls, disabled)
}
export function Tip({ text, help = false }: { text: string; help?: boolean }) {
  return view.tip(text, help)
}
export function UsageButton({ topic, title }: { topic: ManualId; title: string }) {
  return view.usage(topic, title, (label, tab, close) => (
    <Modal title={label} icon={<BookOpen />} close={close} wide>
      <ManualBody topic={topic} view={tab} />
    </Modal>
  ))
}

export function Modal({
  title,
  icon,
  usage,
  close,
  children,
  wide = false,
}: {
  title: string
  children: Child
  close: () => void
  wide?: boolean
  icon?: Child
  usage?: WindowId
}) {
  return view.dialog(title, icon, usage && <UsageButton topic={usage} title={title} />, close, children, wide)
}
export function Pop({
  button,
  children,
  align = 'right',
  id = '',
}: {
  button: (open: boolean) => Child
  children: (close: () => void) => Child
  align?: 'left' | 'right'
  id?: string
}) {
  return view.popover(button, children, align, id)
}
export function Select<T extends string | number>({
  items,
  value,
  label,
  change,
  disabled = false,
}: {
  items: readonly (T | readonly [T, string])[]
  value: T
  label: string
  change: (v: T) => void
  disabled?: boolean
}) {
  const options = items.map((it) =>
    Array.isArray(it) ? { value: String(it[0]), label: it[1] } : { value: String(it), label: String(it) },
  )
  return view.choice(
    options,
    String(value),
    label,
    (v) => change((typeof value === 'number' ? Number(v) : v) as T),
    disabled,
  )
}
export function Field({ label, tip, children }: { label: string; tip?: string; children: Child }) {
  return view.formField(label, tip && <Tip text={tip} />, children)
}
export function NumberBox({
  label,
  value,
  unit,
  change,
  min = -1e12,
  max = 1e12,
  step = 'any',
  immediate = false,
  normalize,
}: {
  label: string
  value: number
  unit?: string
  change: (n: number) => void
  min?: number
  max?: number
  step?: number | 'any'
  immediate?: boolean
  normalize?: (value: number) => number
}) {
  return view.numericField({
    label,
    value,
    unit: unit ?? '',
    change,
    min,
    max,
    step: String(step),
    immediate,
    normalize,
  })
}
export function Toggle({
  name,
  checked,
  change,
}: {
  name: string
  checked: boolean
  change: (on: boolean) => void
}) {
  return view.toggle(name, checked, change)
}
export function Range({
  label,
  min,
  max,
  step = 1,
  value,
  unit = '',
  change,
}: {
  label: string
  min: number
  max: number
  step?: number
  value: number
  unit?: string
  change: (n: number) => void
}) {
  return view.rangeField(label, min, max, step, value, unit, change)
}
export function Seg<T extends string | number>({
  items,
  active,
  set,
  small = false,
}: {
  items: [T, Child][]
  active: T
  set: (id: T) => void
  small?: boolean
}) {
  return view.segmented(
    items.map(([id, label]) => ({ key: String(id), label, selected: id === active })),
    (i) => set(items[i][0]),
    small,
  )
}
export function Panel({
  title,
  icon,
  action,
  reset,
  children,
  cls = '',
}: {
  title: string
  icon?: Child
  action?: Child
  reset?: () => void
  children: Child
  cls?: string
}) {
  return view.panel(title, icon ?? (reset && <SlidersHorizontal />), action, reset, children, cls)
}
export function Stats({ items }: { items: [string, string | number, string?][] }) {
  return view.stats(
    items.map(([label, v, unit]) => ({
      label,
      value: typeof v === 'number' ? metric(v) : v,
      unit: unit ?? '',
    })),
  )
}
export function save(name: string, content: string | Blob | Uint8Array, type = 'text/plain;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content as BlobPart], { type })
  const url = URL.createObjectURL(blob),
    a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60000)
}
export function toCSV(rows: unknown[][]) {
  return (
    '\ufeff' +
    rows
      .map((line) =>
        line
          .map((v) => {
            const s = typeof v === 'number' && !Number.isFinite(v) ? '' : String(v ?? '')
            return (
              '"' +
              (typeof v === 'string' && /^[\s]*[=+@-]/.test(s) ? "'" : '') +
              s.replaceAll('"', '""') +
              '"'
            )
          })
          .join(','),
      )
      .join('\r\n')
  )
}
export const bytes = (size: number) =>
  size >= 1e6 ? (size / 1e6).toFixed(2) + ' MB' : size >= 1e3 ? (size / 1e3).toFixed(2) + ' kB' : size + ' B'
export const baseName = (s: string) => s.replace(/\.[^/.]+$/, '').replace(/[^\w\u4e00-\u9fa5.-]+/g, '_')
export function saveCSV(name: string, rows: unknown[][]) {
  save(name, toCSV(rows), 'text/csv;charset=utf-8')
}
// Only for fixed headers and numeric columns. A million-row export must not
// keep a million separate strings and a second concatenated copy alive.
export function numericCSV(name: string, header: string, n: number, line: (i: number) => string) {
  const parts: BlobPart[] = [header]
  for (let k = 0; k < n; k += 4096) {
    const lines: string[] = []
    for (let j = k; j < Math.min(k + 4096, n); j++) lines.push(line(j))
    parts.push('\r\n' + lines.join('\r\n'))
  }
  save(name, new Blob(parts, { type: 'text/csv;charset=utf-8' }))
}
export function useSize<T extends Element>() {
  const ref = useRef<T>(null),
    [size, set] = useState({ width: 0, height: 0 })
  useEffect(() => {
    const el = ref.current!
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect
      set({ width: Math.round(width), height: Math.round(height) })
    })
    observer.observe(el)
    return () => observer.disconnect()
  }, [])
  return [ref, size] as const
}

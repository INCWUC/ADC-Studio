import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, Check, ChevronDown, CircleHelp, Info, RotateCcw, SlidersHorizontal, X } from 'lucide-react'
import { ManualBody, type ManualId, type WindowId } from './manuals'
import { clamp, metric } from './dsp'
import { mapKeys } from './benchmark'

export const projectKeys = [
  ...mapKeys,
  'ns-design',
  'roots',
  'root-osr',
  'root-bits',
  'ntf-level',
  'search-max',
  'fir-plan',
  'tone-plan',
  'sar-lab',
  'sar-training',
  'sar-validation',
  'sar-alignment',
  'sar-align-options',
  'pvt-data',
  'pvt-limits',
  'pvt-traces',
  'pvt-mode',
  'pvt-params',
  'pvt-auto',
  'paper-style',
  'paper-colors',
  'paper-dpi',
  'scope-dark',
  'scope-base',
  'scope-marks',
]
export function savedTools(template = false) {
  return Object.fromEntries(
    projectKeys
      .filter(
        (k) =>
          workspace.has(k) &&
          (!template ||
            ![
              ...mapKeys,
              'pvt-data',
              'pvt-traces',
              'sar-training',
              'sar-validation',
              'sar-alignment',
              'sar-align-options',
            ].includes(k)),
      )
      .map((k) => [k, workspace.get(k)]),
  )
}
export function loadTools(snapshot: Record<string, unknown>) {
  workspace.delete('map-page')
  for (const k of projectKeys) {
    workspace.delete(k)
    if (Object.hasOwn(snapshot, k)) workspace.set(k, snapshot[k])
  }
}
type Child = React.ReactNode
export type Notify = (s: string) => void

// Persist small tool settings across in-app navigation, never raw samples to disk.
const workspace = new Map<string, unknown>()
// Pass a new setting to a different tool immediately before navigation.
export function prepareTool<T>(key: string, init: () => T, change: (v: T) => T) {
  workspace.set(key, change(workspace.has(key) ? (workspace.get(key) as T) : init()))
}
export function useToolState<T>(
  key: string,
  initial: T | (() => T),
): [T, React.Dispatch<React.SetStateAction<T>>] {
  const [state, set] = useState<T>(() =>
    workspace.has(key)
      ? (workspace.get(key) as T)
      : typeof initial === 'function'
        ? (initial as () => T)()
        : initial,
  )
  useEffect(() => {
    workspace.set(key, state)
  }, [key, state])
  return [state, set]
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
  return (
    <button
      type="button"
      disabled={disabled}
      className={'icon-btn ' + cls}
      aria-label={label}
      title={label}
      onClick={action}
    >
      {children}
    </button>
  )
}
export function Tip({ text, help = false }: { text: string; help?: boolean }) {
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  const open = !!pos
  useEffect(() => {
    if (!open) return
    const dismiss = () => setPos(null)
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('scroll', dismiss, true)
    window.addEventListener('resize', dismiss)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('scroll', dismiss, true)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('keydown', key)
    }
  }, [open])
  const show = (e: React.SyntheticEvent) => {
    const b = e.currentTarget.getBoundingClientRect()
    setPos({
      left: clamp(b.left - 112, 8, innerWidth - 248),
      top: b.top + (b.top > innerHeight - 150 ? -112 : 25),
    })
  }
  return (
    <span
      tabIndex={0}
      role="note"
      aria-label={text}
      className="tip"
      onMouseEnter={show}
      onMouseLeave={() => setPos(null)}
      onFocus={show}
      onClick={show}
      onBlur={() => setPos(null)}
    >
      {help ? <CircleHelp /> : <Info />}
      {pos && (
        <span className="tip-pop" style={pos}>
          {text}
        </span>
      )}
    </span>
  )
}
export function UsageButton({ topic, title }: { topic: ManualId; title: string }) {
  const [view, setView] = useState<string>()
  const name = topic === 'citation' ? '专题文献' : topic === 'measurement' ? '性能记录' : title
  const label = name + ' · 使用说明'
  return (
    <>
      <button
        type="button"
        className="usage-button"
        aria-haspopup="dialog"
        title={label}
        onClick={(e) => {
          // Read the active subview just once. Guide navigation never changes the tool.
          const scope = e.currentTarget.closest('dialog, .content')
          setView(scope?.querySelector<HTMLElement>('[data-manual-view]')?.dataset.manualView ?? '')
        }}
      >
        <BookOpen aria-hidden="true" />
        使用说明
      </button>
      {view !== undefined &&
        createPortal(
          <Modal title={label} icon={<BookOpen />} close={() => setView(undefined)} wide>
            <ManualBody topic={topic} view={view} />
          </Modal>,
          document.body,
        )}
    </>
  )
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
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const d = ref.current!
    d.showModal()
    // Close while still mounted so the browser can restore focus to the opener.
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? 'wide' : ''}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        close()
      }}
    >
      <div className="dialog-inside">
        <div className="dialog-title">
          <h2>
            {icon}
            {title}
          </h2>
          {usage && <UsageButton topic={usage} title={title} />}
          <IconBtn label="关闭" action={close}>
            <X />
          </IconBtn>
        </div>
        {children}
      </div>
    </dialog>
  )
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
  const [open, set] = useState(false),
    r = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function outside(e: PointerEvent) {
      if (!r.current?.contains(e.target as Node)) set(false)
    }
    function key(e: KeyboardEvent) {
      if (e.key === 'Escape') set(false)
    }
    if (open) {
      document.addEventListener('pointerdown', outside)
      document.addEventListener('keydown', key)
    }
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', key)
    }
  }, [open])
  return (
    <div className={'pop ' + id} ref={r}>
      <div className="pop-trigger" onClick={() => set(!open)}>
        {button(open)}
      </div>
      {open && <div className={'pop-menu ' + align}>{children(() => set(false))}</div>}
    </div>
  )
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
  return (
    <div className="select">
      <select
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(e) => change((typeof value === 'number' ? Number(e.target.value) : e.target.value) as T)}
      >
        {items.map((it) =>
          Array.isArray(it) ? (
            <option key={it[0]} value={it[0]}>
              {it[1]}
            </option>
          ) : (
            <option key={String(it)} value={String(it)}>
              {String(it)}
            </option>
          ),
        )}
      </select>
      <ChevronDown />
    </div>
  )
}
export function Field({ label, tip, children }: { label: string; tip?: string; children: Child }) {
  return (
    <div className="field">
      <div className="field-label">
        {label}
        {tip && <Tip text={tip} />}
      </div>
      {children}
    </div>
  )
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
  const [input, set] = useState(String(value)),
    f = useRef(false)
  useLayoutEffect(() => {
    if (!f.current) set(String(value))
  }, [value])
  return (
    <label className="numberbox">
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        value={input}
        onFocus={() => {
          f.current = true
        }}
        onBlur={() => {
          f.current = false
          const v = !input || !Number.isFinite(+input) ? value : clamp(+input, min, max)
          const n = normalize ? normalize(v) : step === 1 ? Math.round(v) : v
          set(String(n))
          if (n !== value) change(n)
        }}
        onChange={(e) => {
          const v = e.target.value
          set(v)
          if (
            v !== '' &&
            Number.isFinite(+v) &&
            (immediate || (+v >= min && +v <= max && (step !== 1 || Number.isInteger(+v))))
          )
            change(+v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
      />
      {unit && <span>{unit}</span>}
    </label>
  )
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
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      className="switchrow"
      onClick={() => change(!checked)}
    >
      <span>{name}</span>
      <i />
    </button>
  )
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
  return (
    <label className="range">
      <span>
        {label}
        <b>
          {value} {unit}
        </b>
      </span>
      <input
        aria-label={label}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--pct': ((value - min) / (max - min)) * 100 + '%' } as React.CSSProperties}
        onChange={(e) => change(+e.target.value)}
      />
    </label>
  )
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
  return (
    <div className={'seg' + (small ? ' small' : '')}>
      {items.map(([id, label]) => (
        <button
          type="button"
          key={id}
          aria-pressed={active === id}
          className={active === id ? 'selected' : ''}
          onClick={() => set(id)}
        >
          {label}
          {active === id && <Check className="sr-only" />}
        </button>
      ))}
    </div>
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
  return (
    <section className={'card panel ' + cls}>
      <header>
        <h3>
          {icon ?? (reset && <SlidersHorizontal />)}
          {title}
        </h3>
        {reset ? (
          <IconBtn label="恢复默认设置" action={reset}>
            <RotateCcw />
          </IconBtn>
        ) : (
          action
        )}
      </header>
      {children}
    </section>
  )
}
export function Stats({ items }: { items: [string, string | number, string?][] }) {
  return (
    <div className="stats">
      {items.map(([k, v, u]) => (
        <div key={k}>
          <span>{k}</span>
          <strong>
            {typeof v === 'number' ? metric(v) : v} {u && <small>{u}</small>}
          </strong>
        </div>
      ))}
    </div>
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

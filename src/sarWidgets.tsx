import { useState, useEffect, useRef } from 'react'
import { Upload, FileCheck2, X, SlidersHorizontal } from 'lucide-react'
import type { Source } from './dsp'
import { Field, NumberBox, Panel, useToolState, type Notify, Toggle } from './ui'
import { readWave, type Dataset } from './cadence'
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
export function timing({ a: { c, n }, patch }: Props) {
  return (
    <Panel title="比较与建立" icon={<SlidersHorizontal />} cls="lab-controls">
      {box('建立时间', c.time, (time) => patch({ time }), 0.001, 1e5, 'ns')}
      {box('时间常数 τ', c.tau, (tau) => patch({ tau }), 0, 1e4, 'ns')}
      {box('比较器失调', c.offset, (offset) => patch({ offset }), -100, 100, 'LSB')}
      <Toggle name="冗余区间居中" checked={c.centered} change={(centered) => patch({ centered })} />
      <p className="lab-note">
        τ 为零时按充分建立处理。居中会把比较门限上移标称重叠宽度的一半，需实际电路支持。
      </p>
      {n * c.time > 1000 / c.fs && <div className="hint warning">各拍建立时间之和已超过一个采样周期。</div>}
    </Panel>
  )
}
export function useInputFile(key: string) {
  const [file, set] = useToolState<File | null>(key, null)
  const [parsed, keep] = useState<{ file: File; d?: Dataset; message?: string }>()
  useEffect(() => {
    if (!file) return
    let canceled = false
    readWave(file, 'auto', () => {})
      .then((d) => {
        if (!canceled) keep({ file, d })
      })
      .catch((e) => {
        if (!canceled) keep({ file, message: e.message })
      })
    return () => {
      canceled = true
    }
  }, [file])
  const input = useRef<HTMLInputElement>(null)
  const data = parsed?.file === file ? parsed?.d : undefined
  const message = !file ? '' : parsed?.file === file ? parsed.message || '' : '正在读取文件…'
  const picker = (title: string, changed?: () => void) => (
    <div className="sar-picker">
      <input
        hidden
        type="file"
        ref={input}
        aria-label={title}
        accept=".csv,.txt,.tsv,.vcsv,.mat"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) {
            set(f)
            changed?.()
          }
          e.target.value = ''
        }}
      />
      <button className="button sm" onClick={() => input.current?.click()}>
        {file ? <FileCheck2 /> : <Upload />}
        {title}
      </button>
      {file && (
        <button
          className="plain"
          title={file.name}
          aria-label={'移除' + title}
          onClick={() => {
            set(null)
            changed?.()
          }}
        >
          <span>{file.name}</span>
          <X />
        </button>
      )}
      {message && (
        <div className="error-text" role="alert">
          {message}
        </div>
      )}
    </div>
  )
  return { file, data, picker }
}
// Yield to the browser during long sweeps. Invalidate runs when a design changes.
export function useSweep<T>(design: Network | string) {
  const [result, keep] = useState<{ design: Network | string; rows: T[]; total: number }>()
  const [busy, wait] = useState(false)
  const stop = useRef(0)
  const cancel = () => {
    clearTimeout(stop.current)
    wait(false)
  }
  useEffect(() => {
    cancel()
    keep(undefined)
    return () => clearTimeout(stop.current)
  }, [design])
  function begin(total: number, measure: (i: number) => T) {
    cancel()
    wait(true)
    const rows: T[] = []
    function next() {
      const t = performance.now()
      do {
        rows.push(measure(rows.length))
      } while (rows.length < total && performance.now() - t < 20)
      keep({ design, rows: rows.slice(), total })
      if (rows.length < total) stop.current = window.setTimeout(next, 0)
      else wait(false)
    }
    stop.current = window.setTimeout(next, 0)
  }
  return { result: design === result?.design ? result : undefined, busy, begin, cancel }
}
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '参数无法使用。')
export function parseList(text: string) {
  const values = text
    .trim()
    .split(/[\s,，;；]+/)
    .map(Number)
  if (!text.trim() || values.some((x) => !Number.isFinite(x))) throw Error('请使用逗号或空格分隔有限数值。')
  return values
}

import { useState, useEffect, useRef } from 'react'
import { Upload, FileCheck2, X } from 'lucide-react'
import type { Source } from './dsp'
import { Field, NumberBox, useToolState, type Notify } from './ui'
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
export const messageOf = (e: unknown) => (e instanceof Error ? e.message : '参数无法使用。')

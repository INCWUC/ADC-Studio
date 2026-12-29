import { exportTable, csvChunks } from '../_build/adc-kernel.mjs'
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
export const toCSV = exportTable
export const bytes = (size: number) =>
  size >= 1e6 ? (size / 1e6).toFixed(2) + ' MB' : size >= 1e3 ? (size / 1e3).toFixed(2) + ' kB' : size + ' B'
export const baseName = (s: string) => s.replace(/\.[^/.]+$/, '').replace(/[^\w\u4e00-\u9fa5.-]+/g, '_')
export function saveCSV(name: string, rows: unknown[][]) {
  save(name, toCSV(rows), 'text/csv;charset=utf-8')
}
// Only for fixed headers and numeric columns. A million-row export must not
// keep a million separate strings and a second concatenated copy alive.
export function numericCSV(name: string, header: string, n: number, line: (i: number) => string) {
  const parts = csvChunks(header, n, line)
  save(name, new Blob(parts, { type: 'text/csv;charset=utf-8' }))
}

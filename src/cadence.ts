import { waveReader, parseWave, isTime, timeUnit as unitScale } from '../_build/adc-kernel.mjs'
// Text import for real transient traces and digital signals from Cadence ViVA.
// Times retain the units shown in the heading until the sampling plan is applied.
// Waveform values with a voltage unit are converted to V as they are read.
import { type Column, parseMat } from './data'
export type Format = 'auto' | 'spectre' | 'viva' | 'vcsv' | 'table' | 'mat'
export type Dataset = {
  name: string
  cols: Column[]
  format: Exclude<Format, 'auto'>
  rows: number
  notices: string[]
}
export const formats: [Format, string][] = [
  ['auto', '自动识别'],
  ['spectre', 'Spectre CSV · 共用时间轴'],
  ['viva', 'ViVA CSV · X/Y 波形'],
  ['vcsv', 'ViVA VCSV · 带信号描述'],
  ['table', '通用文本 · CSV / TXT / TSV'],
  ['mat', 'MATLAB · MAT'],
]
export const formatTitle = (key: Format) => formats.find(([k]) => k === key)![1].split(' ·')[0]
export const MAX_FILE = 256 * 1024 * 1024
export const timeUnit = (s: string) => unitScale(s) || undefined
function dataset(w: ReturnType<typeof parseWave>, name: string): Dataset {
  const cols = w.cols.map(
    (c, i): Column => ({
      name: c.name,
      kind: c.kind,
      unit: c.unit,
      v: c.v,
      ...(c.kind === 'time' ? { scale: c.scale } : { clockOf: c.clock < 0 ? undefined : c.clock }),
      ...(w.implicit && i === 0 ? { implicit: true } : {}),
      ...(c.packed > 0 ? { packedWidth: c.packed } : {}),
      binary: c.binary.length ? c.binary : undefined,
      binaryWidth: c.binary_width < 0 ? undefined : c.binary_width,
      hex: c.hex.length ? c.hex : undefined,
    }),
  )
  return { name, cols, format: w.format, rows: w.rows, notices: w.notices }
}
export function parseWaveText(text: string, fmt: Format = 'auto', name = 'waveform.csv') {
  return dataset(parseWave(text, fmt), name)
}
function matlab(name: string, data: Uint8Array): Dataset {
  const cols = parseMat(data)
  let rows = 0
  for (const c of cols) {
    rows = Math.max(rows, c.v.length)
    if (isTime(c.name)) {
      c.kind = 'time'
      c.scale = timeUnit(c.name) ?? 1
    }
  }
  for (const c of cols)
    if (c.kind !== 'time') {
      const clock = cols.findIndex((x) => x.kind === 'time' && x.v.length === c.v.length)
      if (clock >= 0) c.clockOf = clock
    }
  return { name, cols, rows, format: 'mat', notices: [] }
}
export async function readWave(file: File, fmt: Format, progress: (pct: number) => void) {
  if (!file.size) throw Error('文件为空。')
  if (file.size > MAX_FILE) throw Error('单文件最大 256 MiB，请只导出所需波形或分段导出。')
  const peek = new Uint8Array(await file.slice(0, 8192).arrayBuffer())
  if (fmt === 'mat' || (fmt === 'auto' && /\.mat$/i.test(file.name))) {
    if (file.size > 36 * 1024 * 1024) throw Error('MAT 文件最大 36 MiB。')
    return matlab(file.name, new Uint8Array(await file.arrayBuffer()))
  }
  let enc = 'utf-8'
  if (peek[0] === 0xff && peek[1] === 0xfe) enc = 'utf-16le'
  else if (peek[0] === 0xfe && peek[1] === 0xff) enc = 'utf-16be'
  else if (peek.includes(0))
    throw Error('检测到二进制文件。PSF / PSFXL 数据库请先用 ViVA 的 Trace → Export 导出 CSV 或 VCSV。')
  else if (new TextDecoder().decode(peek, { stream: file.size > peek.length }).includes('\ufffd'))
    enc = 'gb18030'
  const dec = new TextDecoder(enc)
  const parser = waveReader(fmt)
  const consume = (line: string) => {
    const issue = parser.push(line)
    if (issue) throw Error(issue)
  }
  const block = 1024 * 1024
  let tail = ''
  for (let from = 0; from < file.size; from += block) {
    const end = Math.min(from + block, file.size)
    const str = tail + dec.decode(await file.slice(from, end).arrayBuffer(), { stream: end < file.size })
    const lines = str.split(/\r\n?|\n/)
    tail = lines.pop() ?? ''
    if (tail.length > block) throw Error('文件中没有有效换行符，请导出为 CSV 或 VCSV。')
    for (const line of lines) consume(line)
    progress(Math.floor((100 * end) / file.size))
  }
  if (tail.trim()) consume(tail)
  return dataset(parser.finish(), file.name)
}

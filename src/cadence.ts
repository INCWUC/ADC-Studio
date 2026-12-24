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
const maxCells = 20_000_000,
  maxRows = 8_388_608
const timeUnits: Record<string, number> = {
  s: 1,
  sec: 1,
  secs: 1,
  seconds: 1,
  ms: 1e-3,
  us: 1e-6,
  µs: 1e-6,
  μs: 1e-6,
  ns: 1e-9,
  ps: 1e-12,
  fs: 1e-15,
}
const factors: Record<string, number> = {
  '': 1,
  a: 1e-18,
  f: 1e-15,
  p: 1e-12,
  n: 1e-9,
  u: 1e-6,
  µ: 1e-6,
  μ: 1e-6,
  m: 1e-3,
  k: 1e3,
  K: 1e3,
  meg: 1e6,
  M: 1e6,
  G: 1e9,
  T: 1e12,
}
export function timeUnit(name: string) {
  const m = name.trim().match(/(?:^|[\s_([/])((?:[fpnmuµμ]?s|sec|secs|seconds))[\])]?\s*$/i)
  return m ? timeUnits[m[1].toLowerCase()] : undefined
}
function volts(name: string) {
  const m = name.trim().match(/(?:^|[\s_([/])([fpnmuµμkM]?)[vV][\])]?\s*$/)
  return m ? factors[m[1]] : undefined
}
const isTime = (s: string) =>
  /^(?:(?:time|t|时间)(?:$|[.\s_([/:]|[munpfµμ]?s$)|x(?:$|[\s_([]))/i.test(s.trim()) ||
  /^(?:time|t)[munpfµμ]s$/i.test(s.trim())
function axis(label: string) {
  return label.trim().match(/^(.*?)(?:[\s_.:]|^)([xy])(?:\s*[\[(][^)\]]+[)\]])?$/i)
}
function looksLikePair(a: string, b: string) {
  const x = axis(a),
    y = axis(b)
  return x?.[2].toLowerCase() === 'x' && y?.[2].toLowerCase() === 'y'
}
function removeAxis(s: string) {
  return axis(s)?.[1]?.trim() ?? s.replace(/\s*[\[(](?:[a-zµμ]?V|code|logic|bit|VOLT)[)\]]\s*$/i, '').trim()
}
const blankLogic = /^(?:[xXzZ?_\-]+|n\/?a|nan|undefined|nil|inf|-inf|unknown)$/i
const word = /^(?:(\d+)?'([bBdDhH])|0([bBxX]))([a-fA-F0-9_xXzZ]+)$/
function digital(s: string) {
  const m = s.match(word)
  if (!m) return
  const c = (m[2] || m[3]).toLowerCase(),
    base = c === 'b' ? 2 : c === 'd' ? 10 : 16,
    v = m[4].replaceAll('_', '')
  const width = m[1] ? +m[1] : base === 2 ? v.length : base === 16 ? v.length * 4 : 0
  return {
    value: (base === 2 ? /^[01]+$/ : base === 10 ? /^\d+$/ : /^[0-9a-fA-F]+$/).test(v)
      ? parseInt(v, base)
      : NaN,
    width,
    base,
  }
}
function value(raw: string, unit: number) {
  if (!raw || blankLogic.test(raw)) return NaN
  const v = Number(raw)
  if (Number.isFinite(v)) return v
  if (/^(?:high|h|true)$/i.test(raw)) return 1
  if (/^(?:low|l|false)$/i.test(raw)) return 0
  const code = digital(raw)
  if (code) return code.value
  const m = raw.match(
    /^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eEdD][-+]?\d+)?)\s*(meg|[afpnuµμmkKMGT]?)\s*([vVsSA]|Hz|sec)?$/,
  )
  if (!m) return NaN
  return (Number(m[1].replace(/[dD]/, 'e')) * (factors[m[2]] ?? 1)) / (m[2] || m[3] ? unit : 1)
}
const isDataToken = (s: string) =>
  s === '' || Number.isFinite(value(s, 1)) || blankLogic.test(s) || !!digital(s) || /^[01xXzZ_]+$/.test(s)
function cells(s: string, sep: string): string[] {
  if (!s.includes('"')) return sep ? s.split(sep).map((v) => v.trim()) : s.trim().split(/\s+/)
  const parts: string[] = []
  let q = false,
    v = ''
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '"') {
      if (q && s[i + 1] === '"') {
        v += '"'
        i++
      } else if (!q && v.trim().length > 0) v += c
      else q = !q
    } else if (!q && (sep ? c === sep : /\s/.test(c))) {
      if (sep || v.trim()) parts.push(v.trim())
      v = ''
    } else v += c
  }
  if (q) throw Error('引号未闭合。请按每行一个采样点的方式导出。')
  if (sep || v.trim()) parts.push(v.trim())
  return parts
}
function separator(s: string) {
  const counts = [',', ';', '\t']
    .map((sep) => [sep, cells(s, sep).length] as const)
    .sort((a, b) => b[1] - a[1])
  return counts[0][1] > 1 ? counts[0][0] : ''
}
class Blocks {
  private chunks: Float64Array[] = []
  size = 0
  put(v: number) {
    const pos = this.size++ & 8191
    if (!pos) this.chunks.push(new Float64Array(8192))
    this.chunks[this.chunks.length - 1][pos] = v
  }
  finish(n = this.size) {
    const a = new Float64Array(n)
    for (let i = 0; i * 8192 < n; i++)
      a.set(this.chunks[i].subarray(0, Math.min(8192, n - i * 8192)), i * 8192)
    this.chunks = []
    return a
  }
}
type Spec = Omit<Column, 'v' | 'binary' | 'hex'> & { mult?: number }
class Sink {
  numbers = new Blocks()
  binary?: Blocks
  hex?: Blocks
  bits = 0
  hasLetters = false
  last = 0
  hasBinaryDigits = false
  constructor(public spec: Spec) {
    if (spec.kind !== 'time' && spec.kind !== 'bus') {
      this.binary = new Blocks()
      this.hex = new Blocks()
    }
  }
  append(raw: string) {
    const { kind, scale = 1, mult = 1 } = this.spec
    const code = kind !== 'time' && /['xXbB]/.test(raw) ? digital(raw) : undefined
    const unknown = !raw || blankLogic.test(raw) || /^[01xXzZ_]*[xzXZ][01xXzZ_]*$/.test(raw)
    const b = raw.replaceAll('_', '')
    const bin = /^[01]{1,24}$/.test(b)
    if (raw) this.last = this.numbers.size + 1
    if (code?.width) this.spec.packedWidth = Math.max(code.width, this.spec.packedWidth || 0)
    if (kind === 'bus') {
      if (bin) this.bits = Math.max(this.bits, b.length)
      this.numbers.put(code ? code.value : bin ? parseInt(b, 2) : NaN)
      return
    }
    this.numbers.put((code ? code.value : value(raw, kind === 'time' ? scale : mult)) * mult)
    if (this.binary) {
      if (bin || unknown || code?.base === 2) {
        this.binary.put(unknown ? NaN : code ? code.value : parseInt(b, 2))
        if (bin) {
          this.bits = Math.max(this.bits, b.length)
          if (b.length > 1) this.hasBinaryDigits = true
        }
      } else this.binary = undefined
    }
    if (this.hex) {
      if (/^[0-9a-fA-F]{1,6}$/.test(b) || unknown || code?.base === 16) {
        this.hex.put(unknown ? NaN : code ? code.value : parseInt(b, 16))
        if (/[a-fA-F]/.test(b)) this.hasLetters = true
      } else this.hex = undefined
    }
  }
  finish(n: number): Column {
    const { mult: _, ...meta } = this.spec
    const v = this.numbers.finish(n)
    return {
      ...meta,
      v,
      binary: this.hasBinaryDigits ? this.binary?.finish(n) : undefined,
      binaryWidth: this.spec.kind === 'bus' || this.binary ? this.bits : undefined,
      hex: this.hex && this.hasLetters ? this.hex.finish(n) : undefined,
    }
  }
}
function timeSpec(label: string, unit: string): Spec {
  return {
    name: label || 'Time',
    kind: 'time',
    scale: timeUnit(unit) ?? timeUnit(label) ?? 1,
    unit: unit || 's',
  }
}
function signal(label: string, unit: string, t: number | undefined, type = 'Re'): Spec {
  const mult = volts(unit) ?? volts(label)
  return {
    name: label,
    clockOf: t,
    kind: /logicbus/i.test(type) ? 'bus' : /logic|digital/i.test(type) ? 'logic' : 'real',
    mult,
    unit: mult ? 'V' : unit,
  }
}
function vFields(line: string) {
  return line
    .replace(/^\s*;\s*/, '')
    .split(/\s*;\s*/)
    .map((s) => s.replace(/,\s*$/, '').trim())
    .filter(Boolean)
}
function parseVcsv(head: string[]) {
  const groups = head.filter((s) => s.startsWith(';'))
  const ix = groups.findIndex((s) => /^;\s*x\s*,\s*y\b/i.test(s))
  if (ix < 0 || groups.length < ix + 4)
    throw Error('未找到 ViVA VCSV 的 X/Y、数据类型和坐标单位行。普通 X/Y 列请选 ViVA CSV。')
  let names = ix > 0 && !/^;\s*version/i.test(groups[ix - 1]) ? vFields(groups[ix - 1]) : []
  const axes = vFields(groups[ix]),
    types = vFields(groups[ix + 1]),
    labels = vFields(groups[ix + 2]),
    units = vFields(groups[ix + 3])
  if (axes.length === 1 && cells(axes[0], ',').length > 2) {
    const split = (a: string[]) => {
      const f = cells(a[0], ',')
      a.splice(
        0,
        a.length,
        ...Array.from({ length: Math.ceil(f.length / 2) }, (_, j) => f.slice(2 * j, 2 * j + 2).join(',')),
      )
    }
    ;[axes, types, labels, units].forEach(split)
  }
  if (names.length === 1 && axes.length > 1) names = cells(names[0], ',')
  const specs: Spec[] = []
  for (let i = 0; i < axes.length; i++) {
    if (!/^x\s*,\s*y$/i.test(axes[i]) || !types[i] || !labels[i] || !units[i])
      throw Error('VCSV 各信号的描述列数不匹配，请只导出瞬态波形。')
    const [xunit, yunit] = cells(units[i], ','),
      [xlabel, ylabel] = cells(labels[i], ','),
      [tx, ty] = cells(types[i], ',')
    if (/complex|string/i.test(tx + ' ' + ty) || /freq|Hz/i.test(xlabel + ' ' + xunit))
      throw Error('仅支持时间域的实数、逻辑电平或总线。请从 tran 结果导出。')
    const name = (names[i] || ylabel || '信号 ' + (i + 1)).replace(/^"|"$/g, '')
    specs.push(timeSpec(name + ' X', xunit), signal(name, yunit, i * 2, ty))
  }
  return specs
}

const isComment = (s: string) => /^(?:#|\/\/|%|\*|;\s*[^\d+.\-;,])/.test(s)
const isUnits = (a: string[]) =>
  a.some(Boolean) &&
  a.every(
    (v) =>
      !v ||
      /^[([]?(?:[mµμpunfk]?(?:v|a|s)|seconds?|secs?|volt(?:s)?|bit|logic|code|yunit|xunit|1|-)[)\]]?$/i.test(
        v,
      ),
  )
function inspect(preamble: string[], requested: Format) {
  const head: string[] = []
  let vcsv = false,
    sep = '',
    ncols = 0,
    trailing = false,
    rowStart = -1,
    names: string[] = [],
    units: string[] = []
  for (let i = 0; i < preamble.length; i++) {
    const line = preamble[i].trim()
    if (!line) continue
    if (/^;\s*(?:Version\s*,|X\s*,\s*Y\b)/i.test(line)) vcsv = true
    if (/^(?:HEADER|TRACE|SWEEP)$/i.test(line) && requested === 'auto')
      throw Error('这是 Spectre 结果数据库。请先在 ViVA 中选中瞬态信号并导出 CSV 或 VCSV。')
    if (isComment(line)) {
      head.push(line)
      continue
    }
    const delim = separator(line)
    const r = cells(line, delim)
    if (
      r.some(Boolean) &&
      r.every((s) => isDataToken(s) || /^[a-fA-F0-9]{1,6}$/.test(s)) &&
      r.some((s) => s && isDataToken(s))
    ) {
      rowStart = i
      sep = delim
      ncols = r.length
      break
    }
    head.push(line)
  }
  if (rowStart < 0) throw Error('未找到数值行。请导出 CSV / VCSV 时域波形，每行一个时间点，保留信号名称。')
  if (vcsv || requested === 'vcsv') {
    if (requested !== 'auto' && requested !== 'vcsv')
      throw Error('检测到带信号描述的 ViVA VCSV，请选「自动识别」或「ViVA VCSV」。')
    const specs = parseVcsv(head)
    if (ncols > specs.length + 1) throw Error('VCSV 的数据列数超过信号描述，请检查文件。')
    return { specs, sep: sep || ',', rowStart, paired: true, fmt: 'vcsv' as const, trailing: false }
  }
  if (ncols > 257) throw Error('数据超过 256 列。请在 ViVA 里仅选中所需信号。')
  for (const line of head.slice().reverse()) {
    let candidate = cells(line.replace(/^(?:#|\/\/|%|\*)\s*/, ''), sep)
    if (
      candidate.length === ncols - 1 &&
      cells(preamble[rowStart], sep).at(-1) === '' &&
      candidate.length >= 2
    ) {
      trailing = true
      ncols--
    }
    if (candidate.length === ncols + 1 && !candidate.at(-1)) candidate.pop()
    if (candidate.length !== ncols) continue
    if (isUnits(candidate) && !units.length && !(isTime(candidate[0]) && candidate.length > 1)) {
      units = candidate
      continue
    }
    if (candidate.every((s) => s === '' || isDataToken(s))) continue
    names = candidate
    break
  }
  if (names.length && names.at(-1) === '' && cells(preamble[rowStart], sep).at(-1) === '' && ncols >= 3) {
    // A genuine final Y column can be absent in a padded row. Only remove
    // a conventional trailing delimiter when every inspected row has it.
    if (preamble.slice(rowStart).every((l) => !l.trim() || cells(l, sep).at(-1) === '')) {
      names.pop()
      ncols--
      trailing = true
    }
  }
  const hasHeader = names.length > 0
  if (!hasHeader) names = Array.from({ length: ncols }, (_, i) => '列 ' + (i + 1))
  const isXY =
    ncols % 2 === 0 &&
    names.every(
      (s, i) =>
        i % 2 === 1 || looksLikePair(s, names[i + 1]) || (isTime(s) && !isTime(names[i + 1]) && ncols >= 4),
    )
  // ViVA can also put all exported Y traces against one shared X column.
  const isX = (label: string) => axis(label)?.[2].toLowerCase() === 'x'
  const loneX =
    ncols > 1 &&
    !isXY &&
    (isX(names[0]) || (isTime(names[0]) && requested === 'viva')) &&
    !names.slice(1).some((name) => isTime(name) || isX(name))
  const vivaShared = loneX && (requested === 'auto' || requested === 'viva')
  const paired = (requested === 'viva' && !vivaShared) || (requested === 'auto' && isXY)
  const tIndex = names.findIndex(isTime)
  const sharedTime = loneX ? 0 : tIndex >= 0 ? tIndex : requested === 'spectre' && ncols > 1 ? 0 : -1
  if (requested === 'spectre' && isXY && ncols > 2)
    throw Error('检测到多对独立 X/Y 列，建议切换为「ViVA CSV」或「自动识别」。')
  if (paired && (ncols < 2 || ncols % 2 !== 0))
    throw Error('ViVA CSV 需要成对的 X/Y 列。共用时间列时请改选「Spectre CSV」。')
  if (
    (paired || sharedTime === 0 || requested === 'auto') &&
    (/^(freq(?:uency)?|sweep|温度|频率)(?:$|[\s(_[])/i.test(names[0]) || /Hz/i.test(units[0] ?? ''))
  )
    throw Error('检测到频率或扫描轴。FFT 输入应为 tran 瞬态的时间与信号。')
  const fmt =
    paired || vivaShared
      ? 'viva'
      : requested === 'spectre' || (requested === 'auto' && sharedTime >= 0 && ncols >= 2)
        ? 'spectre'
        : 'table'
  const specs = names.map((label, i): Spec => {
    const unit = units[i] || ''
    if (ncols > 1 && (paired ? !(i % 2) : sharedTime === i)) return timeSpec(label, unit)
    const name = paired
      ? removeAxis(label) || removeAxis(names[i - 1]) || '波形 ' + (i + 1) / 2
      : vivaShared
        ? removeAxis(label) || '波形 ' + i
        : label
    return signal(
      name || '列 ' + (i + 1),
      unit || ((volts(label) ?? 0) > 0 ? label : ''),
      paired ? i - 1 : sharedTime >= 0 && ncols > 1 ? sharedTime : undefined,
    )
  })
  if (!hasHeader && ncols === 2 && requested === 'auto' && !paired) specs[0].implicit = true
  return { specs, sep, rowStart, paired, fmt: fmt as Dataset['format'], trailing }
}
class Reader {
  private pre: string[] = []
  private cfg?: ReturnType<typeof inspect>
  private sinks: Sink[] = []
  private rows = 0
  private line = 0
  private label = '文件'
  private notices: string[] = []
  constructor(
    name: string,
    private fmt: Format,
  ) {
    this.label = name
  }
  private setup() {
    const cfg = inspect(this.pre, this.fmt)
    if (!cfg.specs.length || cfg.specs.length > 256) throw Error('请将文件限制在 1 至 256 列之间。')
    this.cfg = cfg
    this.sinks = cfg.specs.map((c) => new Sink(c))
    for (let i = cfg.rowStart; i < this.pre.length; i++) this.row(this.pre[i], i + 1)
    this.pre = []
  }
  private row(line: string, lineNo: number) {
    const s = line.trim()
    if (!s || isComment(s)) return
    const { sep, paired, trailing } = this.cfg!
    const r = cells(sep === '\t' ? line.replace(/\r$/, '') : s, sep)
    if (r.length === this.sinks.length + 1 && r.at(-1) === '') r.pop()
    if (paired && r.length < this.sinks.length && r.length % 2 === 0)
      while (r.length < this.sinks.length) r.push('', '')
    if (r.length !== this.sinks.length || (trailing && r.length > 256))
      throw Error(
        '第 ' +
          lineNo +
          ' 行有 ' +
          r.length +
          ' 列，期望 ' +
          this.sinks.length +
          ' 列。请核对分隔符和导出格式。',
      )
    if (++this.rows > maxRows || this.rows * r.length > maxCells)
      throw Error('波形过大。单文件最多 838 万行和 2,000 万个数值，请按时间段或信号分批导出。')
    for (let i = 0; i < r.length; i++) this.sinks[i].append(r[i])
  }
  push(line: string) {
    this.line++
    if (line.length > 2 ** 20) throw Error('单行数据过长。请导出每行一个时间点的文本文件。')
    if (!this.cfg) {
      this.pre.push(line.replace(/^\uFEFF/, ''))
      if (this.pre.length >= 96) this.setup()
    } else this.row(line, this.line)
  }
  finish(): Dataset {
    if (!this.cfg) this.setup()
    const config = this.cfg!
    if (this.rows < 1) throw Error('未读取到采样点。')
    const columns = this.sinks.map((v, i) => {
      const size = config.paired ? Math.max(this.sinks[i & ~1].last, this.sinks[i | 1].last) : this.rows
      return v.finish(size)
    })
    if (columns[0].implicit) {
      const x = columns[0].v
      let plausible =
        x.length > 1 && x[0] >= 0 && x[x.length - 1] > x[0] && x[x.length - 1] - x[0] < x.length - 1
      for (let k = 1; k < x.length && plausible; k++) plausible = x[k] >= x[k - 1]
      if (plausible) {
        Object.assign(columns[0], { kind: 'time', scale: 1, unit: 's' })
        columns[1].clockOf = 0
        this.notices.push('无表头，推测第 1 列为时间（秒）。请核对时间单位。')
      }
    }
    if (config.paired && columns.some((c) => c.v.length < this.rows))
      this.notices.push('各信号长度不同。已保留各自时间轴，并移除末尾的空白列对。')
    return { cols: columns, rows: this.rows, name: this.label, format: config.fmt, notices: this.notices }
  }
}
export function parseWaveText(text: string, fmt: Format = 'auto', name = 'waveform.csv') {
  const parser = new Reader(name, fmt)
  for (const line of text.split(/\r\n?|\n/)) parser.push(line)
  return parser.finish()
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
  const parser = new Reader(file.name, fmt)
  const block = 1024 * 1024
  let tail = ''
  for (let from = 0; from < file.size; from += block) {
    const end = Math.min(from + block, file.size)
    const str = tail + dec.decode(await file.slice(from, end).arrayBuffer(), { stream: end < file.size })
    const lines = str.split(/\r\n?|\n/)
    tail = lines.pop() ?? ''
    if (tail.length > block) throw Error('文件中没有有效换行符，请导出为 CSV 或 VCSV。')
    for (const line of lines) parser.push(line)
    progress(Math.floor((100 * end) / file.size))
  }
  if (tail.trim()) parser.push(tail)
  return parser.finish()
}

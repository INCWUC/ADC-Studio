import { type Analysis, clamp, dbp, resolvedTone } from './dsp'

export function traceOf(a: Analysis, label: string) {
  return {
    label,
    name: a.source.alias || a.source.name,
    df: a.df,
    fs: a.p.fs,
    n: a.p.n,
    osr: a.p.osr,
    last: a.last,
    spectrum: a.spectrum,
    tones: a.tones,
    spur: a.spurBin,
    correction: dbp(a.enbw * a.df),
    sndr: a.sndr,
    win: a.p.win,
  }
}
export type Trace = ReturnType<typeof traceOf> & { color?: string }
export const palette = ['#174fa5', '#d34722', '#00856a', '#8845ad', '#b7740c', '#375e78']
export type Style = {
  width: number
  height: number
  font: number
  line: number
  mono: boolean
  grid: boolean
  marks: boolean
  zoom: boolean
  left: number
  right: number
  low: number
  high: number
  zoomEnd: number
  psd: boolean
  log: boolean
}
export function initialStyle(a: Trace): Style {
  return {
    width: 88.9,
    height: 60,
    font: 8,
    line: 0.48,
    mono: false,
    grid: true,
    marks: true,
    zoom: false,
    left: 0,
    right: a.fs / 2,
    low: -160,
    high: 0,
    zoomEnd: a.osr > 1 ? a.fs / 2 / a.osr : a.fs / 20,
    psd: false,
    log: false,
  }
}
export function chartError(t: Trace, o: Style) {
  if (![o.left, o.right, o.low, o.high, o.zoomEnd, o.width, o.height, o.font, o.line].every(Number.isFinite))
    return '请输入有限数值。'
  if (o.low >= o.high || o.high - o.low < 5) return '纵轴上限需比下限至少高 5 dB。'
  if (o.left < 0 || o.right > t.fs * 0.500000001 || o.right - o.left < t.df * 1.99999)
    return '横轴范围需在 0 到 Fs/2 内，且至少覆盖 2 个频点间隔。'
  if (o.zoom && (o.zoomEnd < t.df * 2 || o.zoomEnd >= o.right || o.left > 0))
    return '局部放大从 0 Hz 开始，截止频率需位于主图内且至少覆盖 2 个频点间隔。'
  if (
    o.width < 70 ||
    o.height < 42 ||
    o.width > 220 ||
    o.height > 160 ||
    o.line <= 0 ||
    o.font < 6 ||
    o.font > 14
  )
    return '请检查图幅、字号与线宽。'
  return ''
}
type Point = [number, number]
type Item =
  | { kind: 'path'; pts: Point[]; color: string; weight: number; dash: string }
  | {
      kind: 'text'
      x: number
      y: number
      text: string
      size: number
      align: 'middle' | 'start' | 'end'
      rotate: boolean
      color: string
    }
const f = (x: number) => String(+x.toFixed(3))
const ink = '#141820'
const mm = 72 / 25.4
const dashes = ['', '4 1.5', '1 1', '5 2 1 2', '2 1 2 3', '6 2 2 2 1 2']
function ticks(l: number, h: number, n: number) {
  const step = (h - l) / n,
    scale = 10 ** Math.floor(Math.log10(step))
  const spacing = ([1, 2, 2.5, 5, 10].find((v) => v * scale >= step) ?? 10) * scale
  const result: number[] = []
  for (let k = Math.ceil(l / spacing - 1e-9); k <= h / spacing + 1e-9 && result.length < 16; k++)
    result.push(k * spacing)
  return result
}
const fmt = (v: number) => String(+v.toPrecision(6))
export function compose(traces: Trace[], o: Style, screen = false) {
  const a = traces[0],
    W = o.width * mm,
    H = o.height * mm,
    F = o.font
  const items: Item[] = []
  const path = (pts: Point[], color = ink, weight = 0.45, dash = '') =>
    items.push({ kind: 'path', pts, color, weight, dash })
  const text = (
    x: number,
    y: number,
    text: string,
    align: 'middle' | 'start' | 'end' = 'middle',
    size = F,
    rotate = false,
    color = ink,
  ) => items.push({ kind: 'text', x, y, text, align, size, rotate, color })
  const style = (index: number) => {
    const c = traces[index].color
    return {
      color: o.mono ? ink : c && /^#[\da-f]{6}$/i.test(c) ? c : palette[index],
      dash: o.mono ? dashes[index] : '',
    }
  }
  const count = traces.length
  const columns = Math.max(1, Math.min(count, Math.floor((W - 10) / (F * 7.6))))
  const rows = count > 1 ? Math.ceil(count / columns) : 0
  const top = F * (rows * 1.36 + (o.marks ? 2.15 : 1.05)),
    bottom = H - F * 2.95
  const left = F * (screen ? 4.85 : 3.8),
    right = W - F * 1.25
  if (bottom - top < F * 4 || right - left < (o.zoom ? 15 : 9) * F)
    throw Error('当前图幅容纳不下标注，请增大图幅或减小字号。')
  if (count > 1)
    traces.forEach((t, i) => {
      const { color, dash } = style(i),
        x = 6 + ((i % columns) * (W - 10)) / columns,
        y = (Math.floor(i / columns) * 1.36 + 0.96) * F
      path(
        [
          [x, y - F * 0.28],
          [x + F * 1.85, y - F * 0.28],
        ],
        color,
        Math.max(0.72, o.line),
        dash,
      )
      text(x + F * 2.15, y, t.label, 'start', F * 0.94)
    })
  const y = (v: number) => bottom - ((clamp(v, o.low, o.high) - o.low) * (bottom - top)) / (o.high - o.low)
  const yTicks = ticks(o.low, o.high, Math.min(8, Math.max(3, Math.floor((bottom - top) / (F * 2)))))
  text(F * 0.95, (top + bottom) / 2, o.psd ? 'PSD (dBFS/Hz)' : 'Amplitude (dBFS)', 'middle', F, true)
  function panel(l: number, r: number, start: number, end: number, zoom: boolean) {
    const unit = end >= 1e9 ? 1e9 : end >= 1e6 ? 1e6 : end >= 1e3 ? 1e3 : 1
    const suffix = unit === 1e9 ? 'GHz' : unit === 1e6 ? 'MHz' : unit === 1e3 ? 'kHz' : 'Hz'
    const log = o.log && !zoom,
      lo = log ? Math.max(start, a.df) : start
    const u = (v: number) => (log ? Math.log10(v) : v)
    const x = (v: number) => l + ((u(v) - u(lo)) * (r - l)) / (u(end) - u(lo))
    const nt = Math.max(2, Math.min(7, Math.floor((r - l) / F / 3.65)))
    let marks = ticks(lo / unit, end / unit, nt).map((t) => t * unit)
    if (log && end / lo >= 10) {
      const exp = Math.ceil(Math.log10(lo)),
        last = Math.floor(Math.log10(end))
      const stride = Math.max(1, Math.ceil((last - exp + 1) / nt))
      marks = Array.from(
        { length: Math.floor((last - exp) / stride) + 1 },
        (_, i) => 10 ** (exp + i * stride),
      )
    }
    let edge = -Infinity
    for (const k of marks) {
      const v = x(k),
        label = fmt(k / unit),
        half = label.length * F * 0.24
      if (v - half < edge + F * 0.35) continue
      edge = v + half
      if (o.grid)
        path(
          [
            [v, top],
            [v, bottom],
          ],
          '#c9cdd4',
          0.3,
          '1.2 1.6',
        )
      path([
        [v, bottom],
        [v, bottom - F * 0.38],
      ])
      text(
        v,
        bottom + F * 1.17,
        label,
        v + half > W - 2 || (!zoom && o.zoom && v + half > r + 3)
          ? 'end'
          : v - half < l - 3
            ? 'start'
            : 'middle',
      )
    }
    for (const k of yTicks) {
      const v = y(k)
      if (o.grid)
        path(
          [
            [l, v],
            [r, v],
          ],
          '#c9cdd4',
          0.3,
          '1.2 1.6',
        )
      path([
        [l, v],
        [l + F * 0.38, v],
      ])
      if (!zoom) text(l - 3, v + F * 0.32, fmt(k), 'end')
    }
    text((l + r) / 2, H - F * 0.46, (zoom ? 'Zoom' : 'Frequency') + ' (' + suffix + ')')
    // Keep both extrema in time order per display column. Reduce only the drawing.
    for (let i = count - 1; i >= 0; i--) {
      const t = traces[i],
        { color, dash } = style(i)
      const first = Math.max(1, Math.ceil(lo / t.df - 1e-8)),
        last = Math.min(t.spectrum.length - 1, Math.floor(end / t.df + 1e-8))
      const pts: Point[] = []
      const push = (k: number) => pts.push([x(k * t.df), y(t.spectrum[k] - (o.psd ? t.correction : 0))])
      let bucket = -1,
        mn = first,
        mx = first
      const flush = () => {
        push(Math.min(mn, mx))
        if (mn !== mx) push(Math.max(mn, mx))
      }
      for (let j = first; j <= last; j++) {
        const p = Math.floor((x(j * t.df) - l) * 5)
        if (p !== bucket) {
          if (bucket !== -1) flush()
          bucket = p
          mn = mx = j
        }
        if (t.spectrum[j] < t.spectrum[mn]) mn = j
        if (t.spectrum[j] > t.spectrum[mx]) mx = j
      }
      if (bucket !== -1) flush()
      if (pts.length > 1) path(pts, color, o.line, dash)
    }
    path([
      [l, top],
      [r, top],
      [r, bottom],
      [l, bottom],
      [l, top],
    ])
    if (!o.marks) return
    const labels = new Map<number, string>()
    for (const t of a.tones.slice(0, 3))
      if (resolvedTone(t)) labels.set(t.bin, t.order === 1 ? 'F1' : 'HD' + t.order)
    if (a.spur) labels.set(a.spur, labels.has(a.spur) ? labels.get(a.spur) + '/Spur' : 'Spur')
    const targets = [...labels]
      .filter(
        ([k]) => k * a.df >= lo && k * a.df <= end && a.spectrum[k] - (o.psd ? a.correction : 0) >= o.low,
      )
      .sort(([a], [b]) => a - b)
    let lastX = l
    const widths = targets.map(([, name]) => F * (0.55 + name.length * 0.48))
    const size = Math.min(1, (r - l) / widths.reduce((s, v) => s + v, 0))
    targets.forEach(([k, name], i) => {
      const px = x(k * a.df),
        py = y(a.spectrum[k] - (o.psd ? a.correction : 0))
      const pad = (widths[i] * size) / 2
      const lx = clamp(px, lastX + pad, r - widths.slice(i + 1).reduce((s, v) => s + v, 0) * size - pad)
      lastX = lx + pad
      path(
        [
          [lx, top - F * 0.38],
          [px, top],
          [px, py],
        ],
        ink,
        0.42,
        '1.4 1',
      )
      text(lx, top - F * 0.64, name, 'middle', F * 0.9 * size)
    })
  }
  const split = left + (right - left) * 0.61
  panel(left, o.zoom ? split : right, o.left, o.right, false)
  if (o.zoom) panel(split + F * 1.65, right, 0, o.zoomEnd, true)
  return { items, W, H }
}
export type Drawing = ReturnType<typeof compose>
// On-screen figures inherit the live palette. File exports always use the print colors.
export const screenPalette = [
  'var(--trace-blue)',
  'var(--trace-rose)',
  'var(--trace-teal)',
  'var(--trace-violet)',
  'var(--trace-orange)',
  'var(--muted)',
]
const screenColors: Record<string, string> = {
  ...Object.fromEntries(palette.map((color, i) => [color, screenPalette[i]])),
  [ink]: 'var(--muted)',
  '#233654': 'var(--muted)',
  '#243852': 'var(--edge-hover)',
  '#d8dfeb': 'var(--grid)',
  '#c9cdd4': 'var(--grid)',
  '#99abc6': 'var(--edge-hover)',
  '#3979ed': screenPalette[0],
  '#e58716': screenPalette[4],
}

export function vectorSVG({ items, W, H }: Drawing, screen = false) {
  const color = (c: string) => (screen ? screenColors[c] || c : c)
  const text = items
    .map((m) =>
      m.kind === 'path'
        ? '<path fill="none" stroke="' +
          color(m.color) +
          '" stroke-width="' +
          f(screen && m.color === '#3979ed' ? Math.max(0.57, m.weight) : m.weight) +
          '" ' +
          (m.dash ? 'stroke-dasharray="' + m.dash + '" ' : '') +
          'd="M' +
          m.pts.map(([x, y]) => f(x) + ' ' + f(y)).join('L') +
          '"/>'
        : '<text fill="' +
          color(m.color) +
          '" text-anchor="' +
          m.align +
          '" font-size="' +
          f(m.size) +
          '" transform="translate(' +
          f(m.x) +
          ' ' +
          f(m.y) +
          ')' +
          (m.rotate ? ' rotate(-90)' : '') +
          '">' +
          m.text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;') +
          '</text>',
    )
    .join('')
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    f(W / mm) +
    'mm" height="' +
    f(H / mm) +
    'mm" viewBox="0 0 ' +
    f(W) +
    ' ' +
    f(H) +
    '" font-family="' +
    (screen ? 'Inter, Microsoft YaHei, sans-serif' : 'Times New Roman, Liberation Serif, serif') +
    '" stroke-linejoin="round"><rect width="100%" height="100%" fill="' +
    (screen ? 'var(--paper)' : 'white') +
    '"/>' +
    text +
    '</svg>'
  )
}
// PDF standard 14 Times-Roman. Figure strings use printable ASCII, never raw filenames.
export function vectorPDF({ items, W, H }: Drawing) {
  const rgb = (color: string) => [1, 3, 5].map((k) => f(parseInt(color.slice(k, k + 2), 16) / 255)).join(' ')
  const width = (s: string) =>
    Array.from(s, (c) =>
      /[il.,: ]/.test(c) ? 0.25 : /[ft()]/.test(c) ? 0.33 : /[A-Z]/.test(c) ? 0.66 : 0.5,
    ).reduce((v, w) => v + w, 0)
  const stream =
    '1 j\n' +
    items
      .map((m) => {
        if (m.kind === 'path')
          return (
            rgb(m.color) +
            ' RG ' +
            f(m.weight) +
            ' w [' +
            m.dash +
            '] 0 d\n' +
            m.pts.map(([x, y], i) => f(x) + ' ' + f(H - y) + (i ? ' l' : ' m')).join('\n') +
            '\nS\n'
          )
        const shift = m.size * width(m.text) * (m.align === 'middle' ? 0.5 : m.align === 'end' ? 1 : 0)
        const str = m.text.replace(/[^\x20-\x7e]/g, '?').replace(/[()\\]/g, '\\$&')
        return (
          'BT /F1 ' +
          f(m.size) +
          ' Tf ' +
          rgb(m.color) +
          ' rg ' +
          (m.rotate ? '0 1 -1 0 ' : '1 0 0 1 ') +
          f(m.x) +
          ' ' +
          f(H - m.y) +
          ' Tm ' +
          f(-shift) +
          ' 0 Td (' +
          str +
          ') Tj ET\n'
        )
      })
      .join('')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' +
      f(W) +
      ' ' +
      f(H) +
      '] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + 'endstream',
  ]
  let out = '%PDF-1.4\n',
    xref = 'xref\n0 6\n0000000000 65535 f\r\n'
  objects.forEach((obj, i) => {
    xref += String(out.length).padStart(10, '0') + ' 00000 n\r\n'
    out += i + 1 + ' 0 obj\n' + obj + '\nendobj\n'
  })
  return new TextEncoder().encode(
    out + xref + 'trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + out.length + '\n%%EOF\n',
  )
}

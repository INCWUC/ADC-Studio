import { save, type Notify } from './ui'
import { hz } from './dsp'
import {
  type Axis,
  axisLabels,
  designLetter,
  designList,
  designIndex,
  type Benchmark,
  performanceOf,
  reading,
  sourceLabel,
} from './benchmark'
import { type Paper, type Dimension, type Family, displayFamily, rate } from './survey'
import { scales, diamond, pointInk, tick, xTitle } from './mapPlot'

type Figure = {
  axis: Axis
  xAxis: Dimension
  list: Paper[]
  active: Family[]
  bench: Benchmark
  band: { low: number; high: number; active: boolean }
  filtered: boolean
}

// Standalone, fixed-size print colours. No dependency on CSS, transient
// hover elements, the screen width or the currently selected theme.
const inks: Record<Family, string> = {
  SAR: '#2563d8',
  'NS-SAR': '#d13f64',
  Pipeline: '#008675',
  ΣΔ: '#7446c8',
  其他: '#697991',
  SS: '#d3760e',
  Flash: '#aa389d',
  VCO: '#0782a0',
  TI: '#688313',
  Folding: '#9d5c09',
  'Two-Step': '#175e53',
  'Time-based': '#8f51a5',
  Incremental: '#ad2b47',
  Subranging: '#1b427b',
  Algorithmic: '#30734b',
}
const W = 1120
const pictureHeight = (b: Benchmark) => 632 + (b.group ? Math.ceil((1 + b.group.others.length) / 2) * 52 : 0)
const esc = (s: string) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const coord = (n: number) => +n.toFixed(3)
export function mapSvg({ axis, xAxis, list, active, bench, band, filtered }: Figure) {
  const { design } = bench
  const H = pictureHeight(bench)
  const ref = designIndex(bench)
  const badge = (i: number, x: number, y: number) => {
    parts.push(
      `<circle cx="${coord(x)}" cy="${coord(y)}" r="10" fill="${pointInk[i]}" stroke="${i === ref ? '#ffae38' : '#ffffff'}" stroke-width="2"/>`,
    )
    text(x, y + 4, designLetter(i), 'fill="#fff" font-size="12" font-weight="bold" text-anchor="middle"')
  }
  const graph = scales(axis, xAxis, W - 64, 412, bench)
  const { L, T, R, B, x, y, xTicks, yTicks, xStep, marker, log, dots } = graph
  const matches = new Set(list)
  const lit = dots.filter((dot) => matches.has(dot.p))
  const families = new Set(lit.map((dot) => displayFamily(dot.p, active)))
  const axisLabel = axisLabels[axis]
  const parts: string[] = []
  const text = (px: number, py: number, content: string, attrs = '') =>
    parts.push(`<text x="${coord(px)}" y="${coord(py)}" ${attrs}>${esc(content)}</text>`)
  const line = (d: string, stroke = '#d8e1ee') =>
    parts.push(`<path d="${d}" stroke="${stroke}" stroke-dasharray="4 4" fill="none"/>`)
  const title = 'ADC Studio · ' + (xAxis === 'bw' ? '带宽' : '采样率') + '与' + axisLabel.split(' (')[0]
  parts.push(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" fill="#344461" font-size="13" font-family="Inter,Microsoft YaHei,sans-serif"><title>${esc(title)}</title><rect width="100%" height="100%" fill="#fff"/>`,
  )
  text(32, 39, title, 'font-size="22" font-weight="bold" fill="#122341"')
  text(
    W - 32,
    38,
    `匹配 ${list.length} 条 · 绘制 ${lit.length} 个点` +
      (bench.view !== 'all' ? ' · 相近工况 ' + bench.factor + ' 倍内' : ''),
    'text-anchor="end"',
  )
  if (design) {
    const own = performanceOf(design)[axis]
    if (marker)
      parts.push(
        `<path d="${diamond}" transform="translate(42 69) scale(.8)" fill="#ffac36" stroke="#8e4e06"/>`,
      )
    text(
      60,
      74,
      (bench.group ? '基准 ' + designLetter(ref) + ' · ' : '') +
        design.name +
        ' · ' +
        sourceLabel[design.source],
      'font-weight="bold" fill="#864200"',
    )
    text(
      W - 32,
      74,
      `采样率 ${rate(design.fs)} · BW ${hz(design.bw)} · ${axis === 'sndr' ? 'SNDR' : axisLabel.split(' ')[0]} ${own === null ? '未填功耗' : reading(own, axis)}`,
      'text-anchor="end"',
    )
  } else {
    text(32, 73, '工作点按原表架构标签分类，混合架构每个工作点绘制一次。')
  }
  parts.push('<g transform="translate(32 101)">')
  text(L, 11, axisLabel, 'font-weight="bold"')
  for (let j = 0; j < xTicks.length; j++) {
    const v = xTicks[j],
      px = coord(x(v))
    line(`M${px} ${T}V${B}`)
    if (j % xStep === 0) text(px, B + 20, tick(v), 'text-anchor="middle"')
  }
  for (const v of yTicks) {
    const py = coord(y(v))
    line(`M${L} ${py}H${R}`)
    text(L - 9, py + 4, log ? '1e' + v : String(v), 'text-anchor="end"')
  }
  text((L + R) / 2, B + 41, xTitle(xAxis), 'text-anchor="middle"')
  if (band.active && band.high >= xTicks[0] && band.low <= xTicks.at(-1)!) {
    const start = coord(x(band.low)),
      end = coord(x(band.high))
    parts.push(
      `<rect x="${start}" y="${T}" width="${coord(end - start)}" height="${B - T}" fill="#2463d8" opacity=".065"/>`,
    )
    line(`M${start} ${T}V${B}M${end} ${T}V${B}`, '#7d9cd1')
  }
  parts.push('<g fill="#ced6e1" opacity=".75">')
  for (const { p, cx, cy } of dots)
    if (!matches.has(p)) parts.push(`<circle cx="${coord(cx)}" cy="${coord(cy)}" r="3"/>`)
  parts.push('</g><g stroke="#fff" stroke-width=".8">')
  const radius = filtered && lit.length < 50 ? 5.8 : 4.3
  for (const { p, cx, cy } of lit)
    parts.push(
      `<circle cx="${coord(cx)}" cy="${coord(cy)}" r="${radius}" fill="${inks[displayFamily(p, active)]}"/>`,
    )
  parts.push('</g>')
  for (const m of graph.labels) {
    parts.push(
      `<path d="M${coord(m.cx)} ${coord(m.cy)}L${coord(m.x)} ${coord(m.y)}" stroke="#41536b" fill="none"/>`,
    )
    if (m.index !== ref)
      parts.push(
        `<path d="${diamond}" transform="translate(${coord(m.cx)} ${coord(m.cy)}) scale(.77)" stroke="white" stroke-width="2" fill="${pointInk[m.index]}"/>`,
      )
  }
  if (marker) {
    const px = coord(marker.cx),
      py = coord(marker.cy)
    line(`M${L} ${py}H${px}V${B}`, '#b36a05')
    parts.push(
      `<g transform="translate(${px} ${py})"><path d="${diamond}" fill="#ffac36" stroke="#fff" stroke-width="5"/><path d="${diamond}" fill="none" stroke="#8e4e06" stroke-width="1.5"/><circle r="3" fill="#122341"/></g>`,
    )
  }
  for (const m of graph.labels) badge(m.index, m.x, m.y)
  parts.push('</g>')
  if (bench.group)
    designList(bench).forEach((p, i) => {
      const x = 45 + (i % 2) * 532,
        y = 602 + Math.floor(i / 2) * 52
      badge(i, x, y + 5)
      text(x + 20, y, p.name, 'font-weight="bold"')
      text(
        x + 20,
        y + 20,
        [
          i === ref ? '基准' : '',
          sourceLabel[p.source],
          p.review ? '需复核' : '',
          rate(p.fs),
          hz(p.bw),
          reading(performanceOf(p)[axis], axis),
          graph.status[i],
        ]
          .filter(Boolean)
          .join(' · '),
        'font-size="12"',
      )
    })
  let col = 0
  for (const family of families) {
    const px = 42 + (col % 8) * 130,
      py = 544 + Math.floor(col / 8) * 26
    parts.push(`<circle cx="${px}" cy="${py - 4}" r="5" fill="${inks[family]}"/>`)
    text(px + 12, py, family)
    col++
  }
  text(
    32,
    H - 24,
    'B. Murmann · ADC Performance Survey 1997–2026  |  ISSCC & VLSI  |  2026-08-01',
    'font-size="12"',
  )
  text(
    W - 32,
    H - 24,
    design && axis === 'sndr' ? '设计 SNDR 的测试条件可能与文献 HF 不同' : 'BW = fsnyq / 2',
    'text-anchor="end" font-size="12"',
  )
  parts.push('</svg>')
  return parts.join('')
}

export function exportMap(options: Figure, format: 'png' | 'svg', notify: Notify) {
  const code = mapSvg(options)
  const name = 'ADC_Map_' + options.xAxis + '_' + options.axis + '.' + format
  if (format === 'svg') {
    save(name, code, 'image/svg+xml;charset=utf-8')
    notify('已导出性能地图 SVG')
    return
  }
  const url = URL.createObjectURL(new Blob([code], { type: 'image/svg+xml' }))
  const img = new Image()
  const failed = () => notify('PNG 导出失败，可尝试 SVG')
  img.onload = () => {
    URL.revokeObjectURL(url)
    const c = document.createElement('canvas')
    c.width = 2 * W
    c.height = 2 * pictureHeight(options.bench)
    const ctx = c.getContext('2d')
    if (!ctx) {
      failed()
      return
    }
    ctx.drawImage(img, 0, 0, c.width, c.height)
    c.toBlob((b) => {
      if (b) {
        save(name, b)
        notify('已导出性能地图 PNG')
      } else failed()
    }, 'image/png')
  }
  img.onerror = () => {
    URL.revokeObjectURL(url)
    failed()
  }
  img.src = url
}

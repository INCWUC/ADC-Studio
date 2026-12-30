import { mapPicture } from '../_build/adc-view.mjs'
import { save, type Notify } from './ui'
import { type Axis, axisLabels, designList, designIndex, pointInfo, type Benchmark } from './benchmark'
import type { Paper, Dimension, Family } from './survey'
import { pointInk, viewAxes } from './mapPlot'

type Figure = {
  axis: Axis
  xAxis: Dimension
  list: Paper[]
  active: Family[]
  bench: Benchmark
  band: { low: number; high: number; active: boolean }
  filtered: boolean
}

function renderMap(o: Figure) {
  const { axis, xAxis, bench } = o
  return mapPicture({
    axis,
    xAxis,
    caption: axisLabels[axis],
    list: o.list,
    active: o.active,
    filtered: o.filtered,
    band: o.band,
    points: designList(bench).map(pointInfo),
    reference: designIndex(bench),
    colors: pointInk,
    factor: bench.factor,
    nearby: bench.view !== 'all',
    plot: (w, h) => viewAxes(axis, xAxis, w, h, bench),
  })
}
export function mapSvg(options: Figure) {
  return renderMap(options).code
}

export function exportMap(options: Figure, format: 'png' | 'svg', notify: Notify) {
  const { code, width, height } = renderMap(options)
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
    c.width = 2 * width
    c.height = 2 * height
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

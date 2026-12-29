import { interactiveSpectrum } from '../_build/adc-view.mjs'
import type { Analysis } from './dsp'
import { save, baseName, type Notify } from './ui'
const none = new Float64Array()
type Props = {
  a: Analysis
  compare?: Analysis
  reference?: Float64Array
  multi?: import('./tones').ToneResult
  markers: boolean
  floor: boolean
  band: boolean
  notify: Notify
  id?: string
  focus?: { bin: number; title: string }
  depth?: number
}
export function Spectrum({
  a,
  markers,
  floor,
  band,
  notify,
  compare,
  reference,
  multi,
  focus,
  depth = 160,
  id = 'primary',
}: Props) {
  return interactiveSpectrum({
    a,
    id,
    markers,
    floor,
    band,
    depth,
    multi,
    focus,
    overlay: reference ?? compare?.spectrum ?? none,
    comparison: compare?.source.alias || compare?.source.name || '',
    overlay_peak: compare?.spectrum[compare.globalPeak] ?? -Infinity,
    theory: !!reference,
    download: () => exportPlot(id, a, 'png', notify),
  })
}
export function exportPlot(id: string, a: Analysis, kind: 'png' | 'svg' | 'paper', notify: Notify) {
  const svg = document.getElementById('spectrum-' + id) as SVGSVGElement | null
  if (!svg) return
  const clone = svg.cloneNode(true) as SVGSVGElement
  clone.querySelectorAll('[data-transient]').forEach((el) => el.remove())
  const { width, height } = svg.viewBox.baseVal
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  let xml = new XMLSerializer().serializeToString(clone)
  const name = baseName(a.source.name) + '_FFT'
  if (kind === 'paper') {
    clone.querySelectorAll('path[fill^="url"],path[stroke="#2076ee"]').forEach((el) => el.remove())
    clone.querySelectorAll('rect').forEach((el) => {
      if (!el.closest('defs')) el.setAttribute('fill', '#ffffff')
    })
    clone.querySelectorAll('text').forEach((el) => {
      el.setAttribute('fill', '#142031')
      el.removeAttribute('stroke')
    })
    clone.querySelectorAll('path[data-trace]').forEach((el) => el.setAttribute('stroke', '#1154a4'))
    clone.querySelectorAll('line').forEach((el) => {
      if (el.getAttribute('stroke')?.startsWith('#2')) el.setAttribute('stroke', '#cdd7e5')
    })
    xml = new XMLSerializer().serializeToString(clone)
  }
  if (kind !== 'png') {
    save(name + (kind === 'paper' ? '_light' : '') + '.svg', xml, 'image/svg+xml')
    notify('已导出 SVG 矢量图')
    return
  }
  const picture = new Image(),
    addr = URL.createObjectURL(new Blob([xml], { type: 'image/svg+xml' }))
  picture.onload = () => {
    const c = document.createElement('canvas')
    c.width = width * 3
    c.height = height * 3
    c.getContext('2d')!.drawImage(picture, 0, 0, c.width, c.height)
    URL.revokeObjectURL(addr)
    c.toBlob((b) => {
      if (b) {
        save(name + '.png', b)
        notify('已导出 3 倍分辨率 PNG')
      } else notify('导出失败，请尝试 SVG')
    })
  }
  picture.onerror = () => {
    URL.revokeObjectURL(addr)
    notify('图片生成失败，请尝试 SVG')
  }
  picture.src = addr
}

import { token } from './records'
import { type Analysis, type Source, analyze, valid, capturedRate } from './dsp'
import { save, baseName, type Notify } from './ui'
import { type Trace, traceOf } from './figure'
import { paperPage } from '../_build/adc-view.mjs'
import { pngDensity, rasterSize } from '../_build/adc-kernel.mjs'

export async function raster(svg: string, width: number, height: number, dpi: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    const size = rasterSize(width, height, dpi)
    if (!size) throw Error('图幅或分辨率无效。')
    canvas.width = size.width
    canvas.height = size.height
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error()
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const data = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/png'),
    )
    const plan = pngDensity(new Uint8Array(await data.arrayBuffer()), dpi)
    if (!plan) throw Error('PNG 数据不完整。')
    const parts: BlobPart[] = plan.parts.map(({ start, end }) => data.slice(start, end))
    parts.splice(1, 0, plan.header)
    return new Blob(parts, { type: 'image/png' })
  } finally {
    URL.revokeObjectURL(url)
  }
}

type Props = {
  a: Analysis
  sources: Source[]
  compare?: Source
  group: Trace[]
  initialBatch: boolean
  notify: Notify
}
export function PaperPage({ a, group, sources, compare, initialBatch, notify }: Props) {
  return paperPage({
    a,
    source: a.source,
    sources,
    group,
    initialBatch,
    initial: compare ? [token(compare)] : [],
    token,
    rate: capturedRate,
    valid: (s) => !valid(s, a.p),
    trace: (s, label) => traceOf(s === a.source ? a : analyze(s, a.p), label),
    async download(source, ext, content, width, height, dpi) {
      const name = baseName(source) + '_figure.' + ext
      try {
        if (ext === 'png') save(name, await raster(content, width, height, dpi))
        else save(name, content, ext === 'pdf' ? 'application/pdf' : 'image/svg+xml')
        notify('已导出 ' + ext.toUpperCase() + ' 图稿')
      } catch {
        notify('生成失败，请缩小图幅或降低分辨率。')
      }
    },
  })
}

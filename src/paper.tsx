import { useCompared } from './records'
import { useMemo, useState, useRef } from 'react'
import { FileImage, Layers, SlidersHorizontal, Download, ArrowLeft } from 'lucide-react'
import { type Analysis, type Source, analyze, valid, num, metric, hz, capturedRate } from './dsp'
import { Field, Panel, Toggle, NumberBox, Seg, Select, save, useToolState, baseName, type Notify } from './ui'
import {
  type Trace,
  type Style,
  traceOf,
  initialStyle,
  chartError,
  compose,
  vectorSVG,
  vectorPDF,
  palette,
} from './figure'

export async function raster(svg: string, width: number, height: number, dpi: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = Math.round((width * dpi) / 25.4)
    canvas.height = Math.round((height * dpi) / 25.4)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw Error()
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    const data = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject()), 'image/png'),
    )
    // Insert a physical resolution chunk, replacing the browser's default 96 dpi.
    const bytes = new Uint8Array(await data.arrayBuffer()),
      v = new DataView(bytes.buffer)
    const chunk = new Uint8Array(21),
      p = new DataView(chunk.buffer)
    p.setUint32(0, 9)
    chunk.set([112, 72, 89, 115], 4)
    p.setUint32(8, Math.round(dpi / 0.0254))
    p.setUint32(12, Math.round(dpi / 0.0254))
    chunk[16] = 1
    let crc = -1
    for (const b of chunk.subarray(4, 17)) {
      crc ^= b
      for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
    }
    p.setUint32(17, ~crc)
    const pieces: BlobPart[] = [bytes.slice(0, 33), chunk]
    for (let k = 33; k < bytes.length; ) {
      const next = k + 12 + v.getUint32(k)
      if (v.getUint32(k + 4) !== 0x70485973) pieces.push(bytes.slice(k, next))
      k = next
    }
    return new Blob(pieces, { type: 'image/png' })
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
  const [batch, toggle] = useState(initialBatch && group.length > 0)
  const candidates = useMemo(
    () =>
      sources.filter(
        (s) => s !== a.source && Math.abs(a.p.fs / capturedRate(s) - 1) < 1e-8 && !valid(s, a.p),
      ),
    [sources, a],
  )
  const [selected, select] = useCompared(candidates, compare)
  const active = useMemo(
    () => [traceOf(a, 'ADC'), ...selected.map((s, i) => traceOf(analyze(s, a.p), 'Run ' + (i + 2)))],
    [a, selected],
  )
  return (
    <div className="lab">
      <section className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <Layers />
          </span>
          <div>
            <strong>
              {batch ? 'PVT 叠加 · ' + group.length + ' 条曲线' : a.source.alias || a.source.name}
            </strong>
            <small>
              {num((batch ? group[0] : active[0]).n)} 点 · {hz((batch ? group[0] : active[0]).fs)} ·{' '}
              {(batch ? group[0] : active[0]).win} · Times New Roman
            </small>
          </div>
        </div>
        <div className="lab-actions">
          {group.length > 0 && (
            <button className="button sm" onClick={() => toggle(!batch)}>
              {batch ? '使用当前频谱' : '使用 PVT 曲线'}
            </button>
          )}
          <a className="button sm" href={batch ? '#pvt' : '#fft'}>
            <ArrowLeft />
            {batch ? '返回批量分析' : '返回频谱分析'}
          </a>
        </div>
      </section>
      {!batch && a.reason && <div className="hint warning">{a.reason}，请先在频谱分析中检查基波与带宽。</div>}
      <Editor key={batch ? 'batch' : 'single'} traces={batch ? group : active} notify={notify} />
      {!batch && (
        <Panel title="叠加会话数据" icon={<Layers />} cls="lab-compare">
          <p className="lab-note">
            沿用当前 FFT 参数，仅列出采样率一致、样本充足的数据。最多叠加 5 条对照曲线。
          </p>
          <div className="lab-actions">
            {candidates.map((s, i) => (
              <button
                key={i}
                className={'button sm ' + (selected.includes(s) ? 'primary' : '')}
                aria-pressed={selected.includes(s)}
                disabled={selected.length >= 5 && !selected.includes(s)}
                onClick={() =>
                  select(selected.includes(s) ? selected.filter((k) => k !== s) : [...selected, s])
                }
              >
                {s.alias || s.name}
              </button>
            ))}
            {!candidates.length && <a href="#fft">导入其他工况</a>}
          </div>
        </Panel>
      )}
    </div>
  )
}
function Editor({ traces, notify }: { traces: Trace[]; notify: Notify }) {
  const editor = useRef<HTMLDivElement>(null)
  const jump = (selector: string) =>
    editor.current?.querySelector(selector)?.scrollIntoView({ block: 'start' })
  const a = traces[0]
  const [o, set] = useToolState<Style>('paper-style', () => initialStyle(a)),
    [dpi, dots] = useToolState('paper-dpi', 600),
    [names, rename] = useState(new Map<Trace, string>())
  const patch = (s: Partial<Style>) => set((v) => ({ ...v, ...s }))
  const [colors, setColors] = useToolState<string[]>('paper-colors', [])
  const named = useMemo(
    () => traces.map((t, i) => ({ ...t, label: names.get(t)?.trim() || t.label, color: colors[i] })),
    [traces, names, colors],
  )
  const fig = useMemo(() => {
    const error = chartError(a, o)
    if (error) return { error }
    try {
      const drawing = compose(named, o)
      return { svg: vectorSVG(drawing), drawing }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [named, o])
  const download = async (ext: 'svg' | 'pdf' | 'png') => {
    if (!fig.drawing || !fig.svg) return
    const name = baseName(a.name) + '_figure.' + ext
    try {
      if (ext === 'svg') save(name, fig.svg, 'image/svg+xml')
      if (ext === 'pdf') save(name, vectorPDF(fig.drawing), 'application/pdf')
      if (ext === 'png') save(name, await raster(fig.svg, o.width, o.height, dpi))
      notify('已导出 ' + ext.toUpperCase() + ' 图稿')
    } catch {
      notify('生成失败，请缩小图幅或降低分辨率。')
    }
  }
  const field = (label: string, key: keyof Style, min: number, max: number, unit: string, scale = 1) => (
    <Field label={label}>
      <NumberBox
        label={label}
        min={min}
        max={max}
        unit={unit}
        value={+((o[key] as number) / scale).toPrecision(12)}
        change={(v) => patch({ [key]: v * scale })}
      />
    </Field>
  )
  const factor = a.fs >= 2e6 ? 1e6 : a.fs >= 2e3 ? 1e3 : 1,
    unit = factor === 1 ? 'Hz' : factor === 1e3 ? 'kHz' : 'MHz'
  return (
    <div className="lab-grid figure-grid" ref={editor}>
      <Panel
        title="图稿设置"
        icon={<SlidersHorizontal />}
        reset={() => {
          set(initialStyle(a))
          rename(new Map())
          setColors([])
          dots(600)
        }}
        cls="lab-controls"
      >
        <Seg
          active={o.mono ? 'bw' : 'color'}
          items={[
            ['color', '彩色'],
            ['bw', '黑白线型'],
          ]}
          set={(k) => patch({ mono: k === 'bw' })}
        />
        <div className="lab-actions">
          <button
            className="button sm"
            onClick={() => patch({ width: 88.9, height: 60, font: 8, line: 0.48 })}
          >
            IEEE 单栏
          </button>
          <button
            className="button sm"
            onClick={() => patch({ width: 181, height: 85, font: 9, line: 0.55 })}
          >
            IEEE 双栏
          </button>
        </div>
        <div className="lab-fields">
          {field('图宽', 'width', 70, 220, 'mm')}
          {field('图高', 'height', 42, 160, 'mm')}
          {field('字号', 'font', 6, 14, 'pt')}
          {field('线宽', 'line', 0.15, 2.5, 'pt')}
        </div>
        <Seg
          active={o.psd ? 'psd' : 'amp'}
          items={[
            ['amp', '幅度'],
            ['psd', '功率谱密度'],
          ]}
          set={(k) => patch({ psd: k === 'psd', low: k === 'psd' ? -200 : -160 })}
        />
        <div className="lab-fields">
          {field('起始频率', 'left', 0, a.fs / 2 / factor, unit, factor)}
          {field('终止频率', 'right', 0, a.fs / 2 / factor, unit, factor)}
          {field('纵轴下限', 'low', -320, 80, 'dB')}
          {field('纵轴上限', 'high', -300, 100, 'dB')}
        </div>
        <div className="lab-options">
          <Toggle name="自动标注谱线" checked={o.marks} change={(marks) => patch({ marks })} />
          <Toggle name="辅助网格" checked={o.grid} change={(grid) => patch({ grid })} />
          <Toggle name="对数频率轴" checked={o.log} change={(log) => patch({ log })} />
          <Toggle name="带内局部放大" checked={o.zoom} change={(zoom) => patch({ zoom, left: 0 })} />
          {o.zoom && field('放大截止频率', 'zoomEnd', 0, a.fs / 2 / factor, unit, factor)}
        </div>
        <button className="button sm jump-paper" onClick={() => jump('.figure-preview')}>
          <FileImage />
          返回图稿预览
        </button>
      </Panel>
      <div className="lab-stack">
        <Panel
          title="图稿预览"
          icon={<FileImage />}
          cls="figure-preview"
          action={
            <div className="paper-size">
              <span className="lab-tag">
                {o.width} × {o.height} mm
              </span>
              <button className="plain jump-paper" onClick={() => jump('.lab-controls')}>
                <SlidersHorizontal />
                设置
              </button>
            </div>
          }
        >
          {fig.svg ? (
            <div
              className="paper-sheet"
              style={{ '--page-ratio': o.width / o.height } as React.CSSProperties}
              dangerouslySetInnerHTML={{ __html: fig.svg }}
            />
          ) : (
            <div role="alert" className="error-text">
              {fig.error}
            </div>
          )}
          <p className="lab-note">
            标注首条曲线可分离的 F1、HD2、HD3 和带内最大杂散 Spur。纵轴显示逐频点电平，曲线按显示列保留极值。
          </p>
          <div className="lab-actions">
            <button className="button primary sm" disabled={!fig.svg} onClick={() => download('pdf')}>
              <Download />
              矢量 PDF
            </button>
            <button className="button sm" disabled={!fig.svg} onClick={() => download('svg')}>
              矢量 SVG
            </button>
            <button className="button sm" disabled={!fig.svg} onClick={() => download('png')}>
              高清 PNG
            </button>
            <Select
              label="PNG 分辨率"
              items={[
                [300, '300 dpi'],
                [600, '600 dpi'],
              ]}
              value={dpi}
              change={dots}
            />
          </div>
        </Panel>
        <Panel title="曲线与图例" icon={<Layers />} cls="paper-legend">
          {traces.map((t, i) => (
            <div className="trace-key" key={i}>
              <input
                type="color"
                aria-label={'曲线颜色 ' + (i + 1)}
                title="选择曲线颜色"
                disabled={o.mono}
                value={o.mono ? '#171c27' : colors[i] || palette[i]}
                onChange={(e) => {
                  const next = colors.slice()
                  next[i] = e.target.value
                  setColors(next)
                }}
              />
              <div>
                <strong>{t.name}</strong>
                <small>SNDR {metric(t.sndr)} dB</small>
              </div>
              {traces.length > 1 && (
                <input
                  aria-label={'图例 ' + (i + 1)}
                  maxLength={9}
                  value={names.get(t) ?? t.label}
                  onChange={(e) => rename(new Map(names).set(t, e.target.value.replace(/[^\x20-\x7E]/g, '')))}
                />
              )}
            </div>
          ))}
          <p className="lab-note">
            多曲线图例支持 9 个英文字符。SVG 使用 Times New Roman 或系统衬线字体，PDF 使用标准 Times-Roman。
          </p>
        </Panel>
      </div>
    </div>
  )
}

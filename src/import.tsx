import { captureFields } from '../_build/adc-view.mjs'
import { useEffect, useRef, useState, useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ChevronRight,
  ChevronDown,
  CircleCheck,
  FileSpreadsheet,
  Info,
  ArrowLeftRight,
  Download,
  FolderOpen,
  Activity,
  Cpu,
  Binary,
  ShieldCheck,
  X,
} from 'lucide-react'
import { formats, formatTitle, type Format } from './cadence'
import {
  timeLabel,
  timeScales,
  modeNames,
  samplingNames,
  type CaptureSettings,
  type FileInfo,
  type InspectResult,
} from './capture'
import { cadenceSample, examples } from './cadenceExamples'
import { type Source, type Params, hz, num, short, metric, winTypes, windowNames, defaults } from './dsp'
import { Modal, NumberBox, Select, save, IconBtn } from './ui'
import { workerURL } from './jobs'
type Props = { file?: File; previous?: Source; add: (s: Source) => void; close: () => void; current: Params }
type Selection = { file: File; fmt: Format; example: boolean; settings?: CaptureSettings }
type Update = (update: Partial<CaptureSettings>) => void
const options = (items: Record<string, string>) =>
  Object.entries(items).map(([value, label]) => ({ value, label }))
const modes = options(modeNames),
  sampling = options(samplingNames)
const windows = winTypes.map((value) => ({ value, label: windowNames[value] }))
const time_units = timeScales.map(([unit, label]) => ({ value: String(unit), label }))
function Preview({
  view,
  seek,
  locked,
}: {
  view: InspectResult
  seek: (position: number) => void
  locked: boolean
}) {
  const { points, trace, fs, n, meta, minimum, maximum } = view
  const { clockTime, clockValue, left, right, events, level, units } = trace
  const [pick, select] = useState(0)
  const { start, flags } = view
  const last = meta.count - points.length
  const move = (position: number, index = 0) => {
    if (locked) return
    const next = Math.max(0, Math.min(last, position))
    select(index)
    if (next !== start) seek(next)
  }
  const i0 = Math.min(pick, points.length - 1),
    focus = points[i0]
  const [table, expand] = useState(false)
  const withClock = !!clockTime.length
  const [W, H] = [462, withClock ? 212 : 172]
  const x = (t: number) => 42 + ((W - 56) * (t - left)) / (right - left)
  const direct = trace.time.length > 1
  const values = points.map((p) => p.raw)
  const raw = direct ? trace.value.filter(Number.isFinite) : []
  let min = Math.min(...values, ...raw),
    max = Math.max(...values, ...raw)
  if (min === max) {
    min -= 1
    max += 1
  }
  const y = (v: number) => 22 + (89 * (max - v)) / (max - min)
  const low = Math.min(...clockValue.filter(Number.isFinite), level),
    high = Math.max(...clockValue.filter(Number.isFinite), level)
  const yc = (v: number) => 148 + (24 * (high - v)) / (high - low || 1)
  const path = (time: number[], v: number[], toY: (v: number) => number, step = false) => {
    let d = '',
      valid = false
    for (let i = 0; i < v.length; i++) {
      if (!Number.isFinite(v[i])) {
        valid = false
        continue
      }
      const X = x(time[i]).toFixed(2),
        Y = toY(v[i]).toFixed(2)
      if (valid && step) d += ' H' + X + ' V' + Y
      else d += (valid ? ' L' : 'M') + X + ' ' + Y
      valid = true
    }
    return d
  }
  const pp = points.map((p) => p.t)
  const [xunit, label] = timeScales.find(([scale]) => right - left >= scale * 2) ?? timeScales.at(-1)!
  const yd = withClock ? 180 : 127
  const digits = (v: number) =>
    Math.abs(v) >= 1e4 || (Math.abs(v) < 0.001 && v !== 0) ? v.toExponential(1) : short(v, 3)
  return (
    <div className="capture-result">
      <div className="capture-heading">
        <h3>
          <Activity />
          取样预览
        </h3>
        <span className="status-ready">
          <CircleCheck />
          可分析
        </span>
      </div>
      <div className="capture-kpis">
        <div>
          <span>采样频率</span>
          <b>{hz(fs, 5)}</b>
        </div>
        <div>
          <span>有效样本</span>
          <b>{num(meta.count)}</b>
        </div>
        <div>
          <span>FFT 点数</span>
          <b>{num(n)}</b>
        </div>
      </div>
      <div className="capture-plot">
        <div>
          <span>
            <i />
            采样值（{units}）
          </span>
          {withClock && (
            <span>
              <i />
              {meta.clock}
            </span>
          )}
          <em>
            #{num(start)} – {num(start + points.length - 1)}
          </em>
        </div>
        <svg
          role="img"
          aria-label="采样位置与时钟预览"
          viewBox={'0 0 ' + W + ' ' + H}
          onPointerMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect(),
              px = ((e.clientX - rect.left) * W) / rect.width
            select(
              points.reduce(
                (idx, p, i) => (Math.abs(x(p.t) - px) < Math.abs(x(points[idx].t) - px) ? i : idx),
                0,
              ),
            )
          }}
        >
          <defs>
            <clipPath id="import-box">
              <rect x="42" y="3" width={W - 55} height={yd} />
            </clipPath>
          </defs>
          {[min, (min + max) / 2, max].map((v, i) => (
            <g key={i}>
              <text x={36} textAnchor="end" y={y(v) + 3}>
                {digits(v)}
              </text>
              <path d={'M42 ' + y(v) + 'H' + (W - 14)} stroke="#324766" strokeDasharray="3 3" />
            </g>
          ))}
          {pp.map(
            (t, i) =>
              i % 3 === 0 && (
                <g key={i}>
                  <path d={'M' + x(t) + ' 9V' + yd} stroke="#31435b" strokeDasharray="3 4" />
                  <text x={x(t)} y={yd + 15} textAnchor="middle">
                    {short((t - pp[0]) / xunit, 3)}
                  </text>
                </g>
              ),
          )}
          <g clipPath="url(#import-box)">
            <path
              d={
                direct ? path(trace.time, trace.value, y, trace.step) : path(pp, values, y, units === 'code')
              }
              stroke="#49a2ff"
              strokeLinejoin="round"
              strokeWidth="1.7"
              fill="none"
            />
            {withClock && (
              <>
                <path d={'M42 ' + yc(level) + 'H' + (W - 14)} stroke="#a48248" strokeDasharray="4 3" />
                <path
                  d={path(clockTime, clockValue, yc, trace.clockStep)}
                  stroke="#ffc265"
                  strokeWidth="1.35"
                  fill="none"
                />
                {events.map((t, i) => (
                  <path key={i} d={'M' + x(t) + ' 134V' + yd} stroke="#e6ab5c" strokeDasharray="2 2" />
                ))}
              </>
            )}
            <path d={'M' + x(focus.t) + ' 6V' + yd} stroke="#71f4d8" strokeDasharray="3 2" />
          </g>
          {points.map((p, i) => (
            <circle
              key={i}
              cx={x(p.t)}
              cy={y(p.raw)}
              r={i === i0 ? 4.5 : 3.1}
              fill="#45e3cc"
              stroke={i === i0 ? 'white' : '#12233e'}
              strokeWidth={1.3}
            />
          ))}
          {withClock && (
            <text x={36} y={yc(level) + 3} textAnchor="end" fill="#ffc265">
              CLK
            </text>
          )}
          <text x={W / 2} y={H - 3} textAnchor="middle">
            相对时间 ({label})
          </text>
        </svg>
        <footer>
          <span>
            #{num(start + i0)}　{timeLabel(focus.t, 7)}
          </span>
          <b>
            {short(focus.raw, 7)} {units}
          </b>
          <span>{metric(focus.v, 5)} FS</span>
        </footer>
      </div>
      <fieldset className="capture-seek" aria-label="定位取样点" disabled={locked}>
        <div>
          <span>预览起点</span>
          <NumberBox label="预览起点" value={start} min={0} max={last} step={1} change={move} />
          <button disabled={!start} onClick={() => move(0)}>
            开头
          </button>
          <button disabled={!start} onClick={() => move(start - points.length)}>
            上一段
          </button>
          <button disabled={start === last} onClick={() => move(start + points.length)}>
            下一段
          </button>
          <button
            disabled={start === last && i0 === points.length - 1}
            onClick={() => move(last, points.length - 1)}
          >
            末尾
          </button>
        </div>
        <input
          type="range"
          aria-label="滑动预览"
          className="scrub"
          style={{ '--pct': (100 * start) / Math.max(1, last) + '%' } as React.CSSProperties}
          title="仅移动预览，保留取样与分析范围"
          min={0}
          max={last}
          value={start}
          onChange={(e) => move(+e.target.value)}
        />
        {flags.length > 0 && (
          <div>
            {flags.map(({ index, title }) => (
              <button
                key={title}
                onClick={() => {
                  const left = Math.max(0, Math.min(index - Math.floor(points.length / 2), last))
                  move(left, index - left)
                }}
              >
                {title} #{num(index)}
              </button>
            ))}
          </div>
        )}
      </fieldset>
      <div className="capture-rows">
        <div>
          <span>分析信号</span>
          <b>{meta.signal}</b>
        </div>
        <div>
          <span>取样方式</span>
          <b>{meta.method}</b>
        </div>
        <div>
          <span>取样时段</span>
          <b>
            {timeLabel(meta.start)} 至 {timeLabel(meta.end)}
          </b>
        </div>
        <div>
          <span>归一化范围</span>
          <b>
            {short(minimum, 5)} 至 {short(maximum, 5)} FS
          </b>
        </div>
        {meta.clock && (
          <div>
            <span>最大周期偏差</span>
            <b>{meta.deltaPct < 0.00001 ? '＜ 0.00001' : short(meta.deltaPct, 5)} %</b>
          </div>
        )}
      </div>
      {trace.approx && (
        <div className="capture-note">
          <Info />
          预览曲线已简化，取样与 FFT 使用完整数据。
        </div>
      )}
      {meta.warnings.map((w, i) => (
        <div className={'capture-note ' + (/空白列对|共同覆盖/.test(w) ? '' : 'warn')} key={i}>
          <Info />
          {w}
        </div>
      ))}
      <button className="plain capture-more" aria-expanded={table} onClick={() => expand(!table)}>
        查看这 {points.length} 个取样值
        <ChevronDown />
      </button>
      {table && (
        <div className="scroll-table tabular numeric">
          <table>
            <thead>
              <tr>
                <th>序号</th>
                <th>绝对时间</th>
                <th>输出 ({units})</th>
                <th>归一化 FS</th>
              </tr>
            </thead>
            <tbody>
              {points.map(({ t, raw, v }, i) => (
                <tr key={i}>
                  <td>{start + i}</td>
                  <td>{timeLabel(t, 7)}</td>
                  <td>{short(raw, 7)}</td>
                  <td>{metric(v, 6)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
function Fields({
  info,
  s,
  change,
  reset,
}: {
  info: FileInfo
  s: CaptureSettings
  change: Update
  reset: () => void
}) {
  const columns = useMemo(
    () => info.channels.map((c) => ({ ...c, kind: c.kind ?? 'real', fs: c.fs ?? 0 })),
    [info],
  )
  return captureFields({
    columns,
    buses: info.buses,
    settings: { ...s, startSec: s.startSec ?? NaN, endSec: s.endSec ?? NaN },
    modes,
    sampling,
    windows,
    time_units,
    change,
    reset,
  })
}
function WaveFolder() {
  return (
    <svg className="wave-folder" viewBox="0 0 118 78" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="cover-ink" x1="0" y1="0" x2="1" y2=".8">
          <stop stopColor="#438aff" />
          <stop offset="1" stopColor="#254ddd" />
        </linearGradient>
      </defs>
      <g stroke="var(--trace-blue)" strokeWidth="2" strokeLinecap="round" opacity=".64">
        <path d="M4 39H12M8 35V43M100 11H108M104 7V15" />
        <circle cx="104" cy="57" r="2.5" />
        <circle cx="23" cy="9" r="1.5" />
      </g>
      <ellipse cx="59" cy="70" rx="38" ry="4.5" fill="var(--blue)" opacity=".1" />
      <path d="M24 27Q24 20 31 20H46L53 27H85Q92 27 92 34V59L27 60Z" fill="#86adfa" />
      <g transform="rotate(-9 57 32)">
        <rect x="35" y="9" width="48" height="49" rx="5" fill="#eff8ff" stroke="#becff9" />
        <path d="M43 18H73M43 24H63" stroke="#8bb0f6" strokeWidth="3" strokeLinecap="round" />
      </g>
      <path d="M26 38Q25 33 31 33H88Q94 33 93 39L90 62Q89 68 82 68H37Q30 68 29 62Z" fill="url(#cover-ink)" />
      <path d="M26 37Q26 33 31 33H88Q93 33 93 37" stroke="#99c7ff" strokeWidth="1.2" />
      <path
        d="M40 54H48V47H55V41H62V58H69V49H78"
        stroke="white"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="78" cy="49" r="3" fill="#68f5da" />
    </svg>
  )
}
function QuickStart({ open }: { open: (s: Selection) => void }) {
  return (
    <div className="capture-intro">
      <h3>用示例试一次</h3>
      <div className="capture-examples">
        {examples.map(({ fmt, name, label, sub }, i) => {
          const Icon = [Cpu, ArrowLeftRight, Binary][i]
          return (
            <div className={'format-example example-' + i} key={fmt}>
              <button
                onClick={() =>
                  open({
                    file: new File([cadenceSample(fmt)], name, { type: 'text/csv' }),
                    fmt,
                    example: true,
                  })
                }
              >
                <Icon />
                <strong>{label}</strong>
                <span>{sub}</span>
                <ChevronRight />
              </button>
              <IconBtn
                label={'下载 ' + label + ' 示例'}
                action={() => save(name, cadenceSample(fmt), 'text/csv;charset=utf-8')}
              >
                <Download />
              </IconBtn>
            </div>
          )
        })}
      </div>
      <details>
        <summary>
          怎样从 Cadence 导出 <ChevronDown />
        </summary>
        <p>
          在 ViVA 波形窗口选中需要的输出和转换时钟，用 Trace → Export 导出 CSV 或 VCSV。部分版本使用 Trace →
          Save。请保留信号名和时间，选择足够的小数位。
        </p>
        <p>
          同一列时间对应多个信号，选择 Spectre CSV。有 X/Y 列对或一个 X 对多个 Y 时，选择 ViVA
          CSV。若文件包含以分号开头的 Version、X/Y 和类型说明，选择 ViVA VCSV。
        </p>
        <p>
          已有稳定输出码可逐行导入。变步长瞬态可设置 ADC 采样率，或用 CLK / EOC 触发并调整延时。高精度 FFT
          建议仿真时设置 strobeperiod，使保存点与采样时刻一致。
        </p>
        <p>仅导入时间域实数或数字波形。原始 PSF、PSFXL 数据库和 ViVA 会话文件请先导出为 CSV / VCSV。</p>
      </details>
    </div>
  )
}
export function ImportDialog({ file, previous, add, close, current }: Props) {
  const initial = previous?.capture
  const [fmt, setFmt] = useState<Format>(initial?.requested ?? 'auto')
  const [selection, open] = useState<Selection | undefined>(() =>
    file
      ? {
          file,
          fmt,
          example: !!previous?.example,
          settings: initial ? { ...initial.settings, win: current.win } : undefined,
        }
      : undefined,
  )
  const [info, setInfo] = useState<FileInfo>(),
    [s, set] = useState<CaptureSettings>(),
    [view, preview] = useState<InspectResult>()
  const [err, error] = useState(''),
    [progress, load] = useState(0),
    [drag, over] = useState(false),
    [pending, wait] = useState(false),
    [saving, saveNow] = useState(false)
  const ref = useRef<HTMLInputElement>(null),
    worker = useRef<Worker | null>(null),
    revision = useRef(0),
    position = useRef(0),
    body = useRef<HTMLDivElement>(null)
  const change: Update = (patch) => {
    if (s && Object.entries(patch).every(([key, value]) => s[key as keyof CaptureSettings] === value)) return
    revision.current++
    set((o) => (o ? { ...o, ...patch } : o))
    wait(true)
    error('')
  }
  const read = (file: File) => open({ file, fmt, example: false })
  useEffect(() => {
    setInfo(undefined)
    position.current = 0
    set(undefined)
    preview(undefined)
    error('')
    load(0)
    saveNow(false)
    const scrollParent = body.current?.closest('dialog')
    if (scrollParent) scrollParent.scrollTop = 0
    if (!selection) return
    setFmt(selection.fmt)
    const url = workerURL()
    let w: Worker
    try {
      w = new Worker(url)
    } catch {
      URL.revokeObjectURL(url)
      error('浏览器无法启动本地解析线程，请使用桌面版 Chrome 或 Edge 打开本文件。')
      return
    }
    worker.current = w
    w.onerror = () => {
      wait(false)
      saveNow(false)
      error('解析线程异常，请检查文件或缩短导出的时间段。')
    }
    w.onmessage = ({ data: m }) => {
      if (m.id != null && m.id !== revision.current) return
      if (m.type === 'ready') {
        const inf = m.info as FileInfo
        setInfo(inf)
        set(selection.settings ?? inf.initial)
        wait(true)
        load(100)
      }
      if (m.type === 'progress') load(m.pct)
      if (m.type === 'view') {
        position.current = m.preview.start
        preview(m.preview)
        error('')
        wait(false)
      }
      if (m.type === 'error') {
        error(m.text)
        preview(undefined)
        wait(false)
        saveNow(false)
      }
      if (m.type === 'result') add({ ...m.source, localFile: selection.file, example: selection.example })
    }
    w.postMessage({
      type: 'open',
      file: selection.file,
      format: selection.fmt,
      params: selection.example ? defaults : current,
    })
    return () => {
      worker.current = null
      w.terminate()
      URL.revokeObjectURL(url)
    }
  }, [selection])
  useEffect(() => {
    if (!info || !s) return
    const id = ++revision.current
    const t = window.setTimeout(
      () => worker.current?.postMessage({ type: 'preview', id, settings: s, start: position.current }),
      45,
    )
    return () => window.clearTimeout(t)
  }, [info, s])
  const loaded = !!info && !!s
  const busy = !!selection && !loaded && !err
  const selectFormat = (fmt: Format) => {
    setFmt(fmt)
    if (selection) open({ ...selection, fmt, settings: undefined })
  }
  const choose = () => ref.current?.click()
  const submit = () => {
    if (saving || pending || !view || !loaded || err) return
    saveNow(true)
    worker.current?.postMessage({ type: 'accept', id: revision.current })
  }
  return (
    <Modal title="导入数据" usage="import" close={close} wide icon={<FileSpreadsheet />}>
      <div
        className={'capture ' + (loaded ? 'has-data' : '')}
        ref={body}
        onDragOver={(e) => {
          e.preventDefault()
          e.stopPropagation()
          over(true)
        }}
        onDragLeave={(e) => {
          if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) over(false)
        }}
        onDrop={(e) => {
          e.preventDefault()
          e.stopPropagation()
          over(false)
          const f = e.dataTransfer.files[0]
          if (f) read(f)
        }}
      >
        <input
          type="file"
          ref={ref}
          accept=".csv,.vcsv,.txt,.tsv,.dat,.mat,.prn,.out"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) read(f)
            e.target.value = ''
          }}
        />
        <div className="capture-top">
          <div className="capture-format">
            <span>文件格式</span>
            <Select label="文件格式" value={fmt} items={formats} change={selectFormat} />
          </div>
          {loaded && (
            <button className={'filedrop loaded' + (drag ? ' over' : '')} onClick={choose}>
              <FileSpreadsheet />
              <span>
                <strong>
                  {selection?.example ? '示例 · ' : ''}
                  {info.name}
                </strong>
                <small>
                  {formatTitle(info.format)} · {info.channels.filter((c) => c.kind !== 'time').length} 路信号
                  · {num(info.rows)} 行
                </small>
              </span>
              <span>更换</span>
            </button>
          )}
          {loaded && (
            <IconBtn
              label="返回文件选择"
              action={() => {
                open(undefined)
                setFmt('auto')
              }}
            >
              <X />
            </IconBtn>
          )}
        </div>
        {!loaded && (
          <button className={'filedrop' + (drag ? ' over' : '')} onClick={choose}>
            {busy ? <Activity /> : <WaveFolder />}
            <strong>{busy ? '正在解析 ' + selection?.file.name : '点击选择或拖入仿真数据'}</strong>
            {busy ? (
              <progress max="100" value={progress} />
            ) : (
              <span>
                Spectre CSV、ViVA CSV / VCSV、TXT、TSV、DAT、MAT
                <br />
                文本最大 256 MiB · 支持差分电压、码字与多位总线
              </span>
            )}
          </button>
        )}
        {loaded ? (
          <div className="capture-panes">
            <Fields
              key={info.name + info.format}
              info={info}
              s={s}
              change={change}
              reset={() => {
                change(info.initial)
              }}
            />
            <section aria-live="polite" className={'capture-inspect' + (pending ? ' updating' : '')}>
              {err ? (
                <div className="capture-error">
                  <AlertTriangle />
                  <h3>请调整导入设置</h3>
                  <div role="alert">{err}</div>
                  {s.sampling === 'rows' && s.time !== -1 && (
                    <>
                      <button className="button sm" onClick={() => change({ sampling: 'grid', phaseSec: 0 })}>
                        设置固定采样率
                      </button>
                      {s.clock >= 0 && (
                        <button
                          className="button sm"
                          onClick={() => change({ sampling: 'edge', phaseSec: 0 })}
                        >
                          设置时钟边沿
                        </button>
                      )}
                    </>
                  )}
                </div>
              ) : view ? (
                <Preview
                  view={view}
                  locked={saving || pending}
                  seek={(start) => worker.current?.postMessage({ type: 'seek', id: revision.current, start })}
                />
              ) : (
                <div className="capture-error">
                  <Activity />
                  正在计算取样位置…
                </div>
              )}
            </section>
          </div>
        ) : err ? (
          <div role="alert" className="hint warning">
            <AlertTriangle />
            {err}
          </div>
        ) : (
          !busy && <QuickStart open={open} />
        )}
        <div className="dialog-foot">
          {loaded && (
            <button
              className="plain jump-preview"
              onClick={() =>
                body.current?.querySelector('.capture-inspect')?.scrollIntoView({ block: 'start' })
              }
            >
              {err ? '查看问题' : '查看预览'}
            </button>
          )}
          <div className="privacy-note">
            <ShieldCheck />
            {loaded
              ? pending
                ? '更新预览中…'
                : view
                  ? '分析前 ' + num(view.n) + ' 点 · OSR ' + s.osr
                  : '请核对参数'
              : '文件仅在本机处理'}
          </div>
          <button className="button" onClick={close}>
            取消
          </button>
          {loaded ? (
            <button
              className="button primary"
              aria-disabled={!!err || pending || !view || saving}
              disabled={saving || pending || !!err || !view}
              onClick={submit}
            >
              导入并分析
              <ArrowRight />
            </button>
          ) : (
            <button className="button primary" onClick={choose}>
              <FolderOpen />
              选择文件
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

import { useState, useRef, useEffect, useMemo } from 'react'
import {
  ArrowRight,
  Sun,
  Moon,
  Maximize,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  SlidersHorizontal,
  Download,
} from 'lucide-react'
import { type Analysis, type Source, clamp, num, short, hz, valid, defaults } from './dsp'
import { timeLabel, describe, extract } from './capture'
import { parseWaveText } from './cadence'
import { delayExample } from './measure'
import { startJob } from './jobs'
import {
  type Lane,
  outputLane,
  timeAt,
  lowerIndex,
  laneValue,
  observedMargins,
  envelope,
  startingWindow,
} from './scope'
import { Panel, Seg, Select, saveCSV, baseName, useSize, useToolState, Toggle } from './ui'
const colors = ['#235dce', '#00796c', '#9c5403', '#7541c9', '#b62f61', '#427222']
const bright = ['#73abff', '#37dec0', '#ffc273', '#c4a2ff', '#ff8fab', '#aade64']
const stamp = (t: number) => (Number.isFinite(t) ? timeLabel(t, 3) : '—')
function show(v: number, l: Lane, base: number, bits: number) {
  if (!Number.isFinite(v)) return '—'
  if (!l.bus || base === 10 || !Number.isInteger(v)) return short(v, 5)
  return (
    (base === 16 ? '0x' : '') +
    v
      .toString(base)
      .toUpperCase()
      .padStart(Math.ceil(bits / (base === 16 ? 4 : 1)), '0')
  )
}
function demo() {
  const text = delayExample(),
    name = 'SAR_EOC_settling.csv'
  const d = parseWaveText(text, 'auto', name),
    i = describe(d, defaults)
  const s = extract(d, i, { ...i.initial, phaseSec: 50e-9 }, defaults).source
  return { ...s, localFile: new File([text], name), example: true }
}
type Props = {
  a: Analysis
  add: (s: Source) => void
  apply: (start: number, end: number, page: string) => void
}
type Window = [number, number]
export function ScopePage({ a, add, apply }: Props) {
  const { source: s, p } = a,
    c = s.capture,
    fs = p.fs
  const [root, size] = useSize<HTMLDivElement>(),
    outer = useRef<HTMLDivElement>(null)
  const output = useMemo(() => outputLane(s, fs), [s, fs])
  const [raw, setRaw] = useState<Lane[]>([]),
    [failure, warn] = useState(''),
    [hidden, hide] = useState<number[]>([])
  const [loaded, ready] = useState(false)
  useEffect(() => {
    if (s.localFile && c)
      return startJob(
        { type: 'scope', file: s.localFile, plan: { params: p, capture: c } },
        (m) => {
          if (m.type === 'lanes') {
            setRaw(m.lanes)
            hide(m.lanes.slice(5).map((l) => l.id))
            ready(true)
          }
        },
        (e) => {
          warn(e)
          ready(true)
        },
      )
  }, [c, p, s])
  const lanes = useMemo(() => [output, ...raw].filter((l) => !hidden.includes(l.id)), [raw, output, hidden])
  const first = timeAt(output, 0),
    last = timeAt(output, s.samples.length - 1),
    dt = 1 / fs
  const minT = Math.min(first, ...raw.map((l) => timeAt(l, 0))),
    maxT = Math.max(last, ...raw.map((l) => timeAt(l, l.v.length - 1)))
  const initial = startingWindow(s, fs, p.start)
  const [range, setRange] = useState<Window>(initial),
    [t0, t1] = range,
    span = t1 - t0
  const [dark, tint] = useToolState('scope-dark', true),
    [marks, mark] = useToolState('scope-marks', true)
  const [base, radix] = useToolState('scope-base', 10),
    [mode, tool] = useState('cursor'),
    [panel, expand] = useState(false)
  const [ab, setAB] = useState<Window>([
    timeAt(output, p.start),
    timeAt(output, Math.min(s.samples.length - 1, p.start + (c?.settings.sampling === 'edge' ? 4 : 63))),
  ])
  const [active, pick] = useState(0),
    [band, preview] = useState<Window>()
  const drag = useRef<
    { t: number; from: number; index: number; mode: string; shift: number; initial: Window } | undefined
  >(undefined)
  const width = Math.max(240, size.width),
    left = width < 500 ? 96 : 124,
    right = width - 14,
    w = right - left,
    h = lanes.length <= 2 ? 142 : 92
  const height = h * lanes.length + 62
  const X = (t: number) => left + (w * (t - t0)) / span
  // Keep the lines at the sampled times even when the two draggable tabs need to fan out.
  const tabs = ab.map((t) => X(t))
  if (ab.every((t) => t >= t0 && t <= t1) && Math.abs(tabs[1] - tabs[0]) < 24) {
    const center = clamp((tabs[0] + tabs[1]) / 2, left + 12, right - 12)
    const first = ab[0] <= ab[1] ? 0 : 1
    tabs[first] = center - 12
    tabs[1 - first] = center + 12
  }
  const at = (px: number) =>
    t0 + span * clamp((px - root.current!.getBoundingClientRect().left - left) / w, 0, 1)
  const zoom = (lo: number, len: number) => {
    len = clamp(
      len,
      Math.max(dt / 100, Number.EPSILON * Math.max(Math.abs(minT), Math.abs(maxT)) * 8),
      maxT - minT,
    )
    lo = clamp(lo, minT, maxT - len)
    setRange([lo, lo + len])
  }
  useEffect(() => {
    const el = root.current!
    const onWheel = (e: WheelEvent) => {
      if (!e.deltaY) return
      e.preventDefault()
      const t = at(e.clientX),
        f = e.deltaY > 0 ? 1.4 : 1 / 1.4
      zoom(t + (t0 - t) * f, span * f)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  })
  const follow = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const t = at(e.clientX - d.shift)
    if (d.mode === 'pan') zoom(d.from - ((e.clientX - d.t) * span) / w, span)
    else if (d.mode === 'box') preview([d.t, t])
    else setAB((prev) => (d.index === 0 ? [t, prev[1]] : [prev[0], t]))
  }
  const lo = Math.min(...ab),
    hi = Math.max(...ab),
    delta = hi - lo
  const start = lowerIndex(output, lo - dt * 1e-8),
    end = lowerIndex(output, hi + dt * 1e-8, true),
    count = end - start
  const issue =
    count < 64
      ? '请选中至少 64 个采样点，当前选中 ' + count + ' 个。'
      : valid(s, { ...p, start, n: count, frames: 1 })
  const x = lowerIndex(output, ab[0]),
    near =
      x === s.samples.length || (x > 0 && ab[0] - timeAt(output, x - 1) < timeAt(output, x) - ab[0])
        ? x - 1
        : x
  const gap = useMemo(() => observedMargins(raw, timeAt(output, near)), [raw, output, near])
  const grid = Math.max(w < 200 ? 1 : 2, Math.floor(w / 106))
  const lines = useMemo(
    () =>
      lanes.map((l, i) => {
        const idx = envelope(l, t0, t1, w)
        let low = Infinity,
          high = -Infinity
        for (const j of idx)
          if (Number.isFinite(l.v[j])) {
            low = Math.min(low, l.v[j])
            high = Math.max(high, l.v[j])
          }
        if (!Number.isFinite(low)) low = high = 0
        const top = 29 + h * i
        const Y = (v: number) => top + h - 18 - (h - 36) * (low === high ? 0.5 : (v - low) / (high - low))
        let path = '',
          ongoing = false
        const dots: React.ReactNode[] = []
        for (const j of idx) {
          const value = l.v[j]
          if (!Number.isFinite(value)) {
            ongoing = false
            continue
          }
          const x = clamp(X(timeAt(l, j)), -10000, width + 10000),
            y = Y(value)
          const px = +x.toFixed(2),
            py = +y.toFixed(2)
          path += !ongoing ? 'M' + px + ' ' + py : l.hold ? 'H' + px + 'V' + py : 'L' + px + ' ' + py
          ongoing = true
          if (l === output && idx.length < 250) dots.push(<circle key={j} cx={x} cy={y} r={2.7} />)
          if (l.bus && idx.length < 50 && j + 1 < l.v.length) {
            const next = X(timeAt(l, j + 1)),
              str = show(value, l, base, s.bits || 1)
            if (next - x > str.length * 7 + 4 && x >= left - 1 && next <= right + 1)
              dots.push(
                <text key={'v' + j} x={(next + x) / 2} y={y - 5} textAnchor="middle">
                  {str}
                </text>,
              )
          }
        }
        const color = (dark ? bright : colors)[i % 6]
        return (
          <g key={l.id}>
            <line className="scope-grid" x1={0} x2={width} y1={top + h} y2={top + h} />
            <foreignObject x={8} y={top + h / 2 - 18} width={left - 16} height={36}>
              <div className="lane-label" title={l.name + ' · ' + l.unit} style={{ color }}>
                <strong>
                  <bdi dir="ltr">
                    {l.name.length > left / 9 ? l.name.split('/').at(-1) || l.name : l.name}
                  </bdi>
                </strong>
                <span>{l.unit}</span>
              </div>
            </foreignObject>
            <text x={left - 6} y={top + 14} textAnchor="end">
              {short(high, 3)}
            </text>
            <text x={left - 6} y={top + h - 8} textAnchor="end">
              {short(low, 3)}
            </text>
            <g clipPath="url(#adc-clip)" fill={color}>
              <path d={path} stroke={color} strokeWidth="1.5" strokeLinejoin="round" fill="none" />
              {dots}
            </g>
          </g>
        )
      }),
    [lanes, width, t0, t1, base, dark, output, s.bits],
  )
  const j0 = lowerIndex(output, t0),
    j1 = lowerIndex(output, t1, true)
  const download = () =>
    saveCSV(baseName(s.name) + '_cursors.csv', [
      ['index', 'time_s', ...lanes.map((l) => l.name + ' (' + l.unit + ')')],
      ...Array.from({ length: count }, (_, i) => {
        const t = timeAt(output, start + i)
        return [
          i + start,
          t,
          ...lanes.map((l) => {
            const y = laneValue(l, t)
            return Number.isFinite(y) ? y : ''
          }),
        ]
      }),
    ])
  return (
    <div className="stack scope-view">
      <div className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <SlidersHorizontal />
          </span>
          <div>
            <strong>
              {c?.signal || 'ADC 输出'} · {hz(fs)}
            </strong>
            <small>
              {num(s.samples.length)} 个取样点 · {c?.method || '均匀采样'}
            </small>
          </div>
        </div>
        <div className="lab-actions">
          <button className="button sm" onClick={() => add(demo())}>
            EOC 示例
          </button>
          <button className="button sm" onClick={() => expand(!panel)}>
            通道设置 · {lanes.length}
          </button>
          <button className="button sm" onClick={() => tint(!dark)}>
            {dark ? <Sun /> : <Moon />}
            {dark ? '浅色' : '深色'}
          </button>
        </div>
      </div>
      {failure && <div className="hint warning">{failure}</div>}
      {!loaded && s.localFile && <progress />}
      {panel && (
        <Panel title="显示通道">
          <div className="lab-actions">
            {[output, ...raw].map((l) => (
              <label key={l.id} className="code-option">
                <input
                  type="checkbox"
                  disabled={l.id === -1}
                  checked={!hidden.includes(l.id)}
                  onChange={() =>
                    hide(hidden.includes(l.id) ? hidden.filter((i) => i !== l.id) : [...hidden, l.id])
                  }
                />
                {l.name}
              </label>
            ))}
          </div>
        </Panel>
      )}
      <div ref={outer} className={'card scope-box' + (dark ? ' scope-dark' : '')}>
        <div className="scope-bar scope-tools">
          <Seg
            items={[
              ['cursor', '游标'],
              ['pan', '平移'],
              ['box', '框选'],
            ]}
            active={mode}
            set={tool}
          />
          <div className="lab-actions">
            {(
              [
                ['放大', ZoomIn, 0.5],
                ['缩小', ZoomOut, 2],
                ['复位', RotateCcw, 0],
                ['全屏', Maximize, -1],
              ] as const
            ).map(([name, Icon, f]) => (
              <button
                className="scope-btn"
                key={name}
                title={name}
                aria-label={name}
                onClick={() =>
                  f === -1
                    ? document.fullscreenElement
                      ? document.exitFullscreen()
                      : outer.current?.requestFullscreen?.()
                    : f
                      ? zoom(t0 + ((1 - f) * span) / 2, span * f)
                      : setRange(initial)
                }
              >
                <Icon />
              </button>
            ))}
          </div>
          <Select
            label="总线进制"
            items={[
              [10, '十进制'],
              [16, '十六进制'],
              [2, '二进制'],
            ]}
            value={base}
            change={radix}
          />
          <Toggle name="采样线" checked={marks} change={mark} />
        </div>
        <div
          ref={root}
          className="scope-svg"
          style={{ cursor: mode === 'pan' ? 'grab' : 'crosshair' }}
          onPointerDown={(e) => {
            const px = e.clientX - e.currentTarget.getBoundingClientRect().left
            const tag = (e.target as Element).closest('[data-cursor]')
            if (px < left - 4 && !tag) return
            e.currentTarget.setPointerCapture(e.pointerId)
            const kind = e.button === 1 || e.shiftKey ? 'pan' : mode
            const handle = kind === 'cursor' && tag ? Number(tag.getAttribute('data-cursor')) : -1
            const t = at(e.clientX)
            const distance = ab.map((v) => (v >= t0 && v <= t1 ? Math.abs(X(v) - px) : Infinity))
            const nearest = distance[active] <= distance[1 - active] ? active : 1 - active
            const which = handle >= 0 ? handle : distance[nearest] < 9 ? nearest : active
            const shift = handle >= 0 ? px - X(ab[handle]) : 0
            drag.current = {
              index: which,
              initial: ab,
              shift,
              t: kind === 'pan' ? e.clientX : t,
              from: t0,
              mode: kind,
            }
            if (handle < 0) follow(e)
          }}
          onPointerMove={follow}
          onPointerUp={(e) => {
            const d = drag.current
            if (!d) return
            const t = at(e.clientX)
            if (d.mode === 'box' && Math.abs(t - d.t) > (span * 4) / w) {
              const l = Math.min(t, d.t),
                u = Math.max(t, d.t)
              setAB([l, u])
              zoom(l, u - l)
            } else if (d.mode === 'cursor') pick(1 - d.index)
            drag.current = undefined
            preview(undefined)
          }}
          onPointerCancel={() => {
            if (drag.current?.mode === 'cursor') setAB(drag.current.initial)
            drag.current = undefined
            preview(undefined)
          }}
          onDoubleClick={() => setRange(initial)}
        >
          <svg width="100%" height={height} viewBox={'0 0 ' + width + ' ' + height}>
            <defs>
              <clipPath id="adc-clip">
                <rect x={left} y="0" width={w} height={height} />
              </clipPath>
            </defs>
            {Array.from({ length: grid + 1 }, (_, j) => (
              <g key={j}>
                <line
                  className="scope-grid"
                  x1={left + (j * w) / grid}
                  x2={left + (j * w) / grid}
                  y1={24}
                  y2={height - 31}
                />
                <text x={left + (j * w) / grid} y={height - 10} textAnchor={j === grid ? 'end' : 'middle'}>
                  {stamp(t0 + (span * j) / grid)}
                </text>
              </g>
            ))}
            {marks &&
              j1 - j0 <= 80 &&
              Array.from({ length: j1 - j0 }, (_, i) => {
                const px = X(timeAt(output, j0 + i))
                return (
                  <line
                    key={i}
                    x1={px}
                    x2={px}
                    y1={24}
                    y2={height - 31}
                    stroke="#15ba9e"
                    strokeOpacity=".54"
                    strokeDasharray="3 4"
                  />
                )
              })}
            {lines}
            {ab.map((v, i) =>
              v < t0 || v > t1 ? null : (
                <g key={i} transform={'translate(' + X(v) + ',0)'} fill={i ? '#f59a3c' : '#538aff'}>
                  <path
                    d={'M' + (tabs[i] - X(v)) + ' 23 L0 30 V' + (height - 31)}
                    fill="none"
                    stroke={i ? '#f59a3c' : '#538aff'}
                    strokeWidth={1.4}
                  />
                  <g data-cursor={i} transform={'translate(' + (tabs[i] - X(v)) + ',0)'}>
                    <rect x="-10" y="3" width="20" height="20" rx="5" />
                    <text fill="#07182f" fontWeight="720" textAnchor="middle" y="17">
                      {i ? 'B' : 'A'}
                    </text>
                  </g>
                </g>
              ),
            )}
            {band && (
              <rect
                x={X(Math.min(...band))}
                width={Math.abs(X(band[0]) - X(band[1]))}
                y="24"
                height={height - 55}
                fill="#4288ff"
                opacity=".23"
              />
            )}
          </svg>
        </div>
        <div className="scope-bar scope-readouts">
          {ab.map((t, i) => (
            <button
              key={i}
              className={'cursor-btn ' + (i ? 'b' : 'a') + (active === i ? ' is-on' : '')}
              onClick={() => {
                pick(i)
                tool('cursor')
              }}
            >
              {i ? 'B' : 'A'}　{stamp(t)}
            </button>
          ))}
          <span>Δt {stamp(delta)}</span>
          <span>1/Δt {delta ? hz(1 / delta) : '—'}</span>
          <span>{num(count)} 点</span>
          <button className="scope-btn" onClick={() => zoom(t0 - span * 0.9, span)}>
            上一段
          </button>
          <button className="scope-btn" onClick={() => zoom(t0 + span * 0.9, span)}>
            下一段
          </button>
          <button className="scope-btn" onClick={() => zoom(minT, maxT - minT)}>
            全览
          </button>
        </div>
      </div>
      <div className="inline-actions">
        <p className="lab-note">
          滚轮缩放，Shift 拖动平移。框选同时更新 A/B 区间。绿色虚线为取样时刻，超过 80 点时隐藏。
        </p>
        <div className="lab-actions">
          <button className="button sm" onClick={() => setAB([first, last])}>
            选中全部
          </button>
          <button className="button sm" disabled={!count} onClick={download}>
            <Download />
            区间 CSV
          </button>
          <button className="button sm" disabled={count < 1} onClick={() => apply(start, end, 'linearity')}>
            分析 DNL / INL
          </button>
          <button
            className="button primary sm"
            disabled={!!issue}
            title={issue}
            onClick={() => apply(start, end, 'fft')}
          >
            区间 FFT <ArrowRight />
          </button>
        </div>
      </div>
      {issue && <div className="hint">区间 FFT · {issue}</div>}
      <Panel title="双游标测量">
        <div className="scroll-table scope-measure">
          <table>
            <thead>
              <tr>
                {['信号', 'A', 'B', 'B − A', '单位'].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {lanes.map((l) => {
                const v = laneValue(l, ab[0]),
                  u = laneValue(l, ab[1])
                return (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td data-label="A">{show(v, l, base, s.bits || 1)}</td>
                    <td data-label="B">{show(u, l, base, s.bits || 1)}</td>
                    <td data-label="B − A">{short(u - v, 6)}</td>
                    <td>{l.unit}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
        {raw.some((l) => l.digital) && (
          <p className="lab-note">
            距 A 最近的采样点 #{near} · 前次翻转至采样 {stamp(gap[0])}，采样至下次翻转 {stamp(gap[1])}
            。仅统计导出数据可见的输入码变化或位线过阈值事件。
          </p>
        )}
      </Panel>
    </div>
  )
}

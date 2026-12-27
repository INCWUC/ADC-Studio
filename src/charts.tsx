import React, { useId, useState } from 'react'
import { clamp, short } from './dsp'
import { useSize } from './ui'
export const colors = [
  'var(--trace-blue)',
  'var(--trace-teal)',
  'var(--trace-violet)',
  'var(--trace-orange)',
  'var(--trace-rose)',
  '#5c84af',
  '#42aad0',
  '#c58447',
]
export type Line = { y: ArrayLike<number>; label: string; color?: string }
type Options = {
  lines: Line[]
  xLabel: string
  yLabel: string
  x0?: number
  x1?: number
  min?: number
  max?: number
  d?: number
  bars?: boolean
  points?: boolean
  step?: boolean
  unit?: string
  digits?: number
  log?: boolean
  integerTicks?: boolean
  selected?: number
  onSelect?: (index: number) => void
}
export function minMax(y: ArrayLike<number>) {
  let max = -Infinity,
    min = Infinity
  for (let i = 0; i < y.length; i++) {
    if (!Number.isFinite(y[i])) continue
    max = Math.max(max, y[i])
    min = Math.min(min, y[i])
  }
  return [min, max]
}
function pretty(n: number) {
  if (Math.abs(n) < 1e-14) return '0'
  if (Math.abs(n) >= 1e5 || Math.abs(n) < 0.0001) return n.toExponential(1)
  return String(+n.toPrecision(5))
}
// Use round labels without modifying the integration limits or the plotted samples.
function tickValues(low: number, high: number, target: number) {
  const raw = (high - low) / target
  if (!Number.isFinite(raw) || raw <= 0) return [low].filter(Number.isFinite)
  const scale = 10 ** Math.floor(Math.log10(raw))
  const step = scale * ([1, 2, 2.5, 5, 10].find((v) => scale * v >= raw * 0.84) ?? 10)
  const first = Math.ceil(low / step - 1e-9)
  const ticks: number[] = []
  for (let i = 0; i < target + 3; i++) {
    const value = (first + i) * step
    if (value > high + step * 1e-9) break
    if (Number.isFinite(value)) ticks.push(+value.toPrecision(10))
  }
  return ticks
}
export function Plot({
  lines,
  xLabel,
  yLabel,
  x0 = 0,
  x1,
  min,
  max,
  bars,
  unit = '',
  points,
  step,
  digits = 4,
  log = false,
  integerTicks = false,
  selected,
  onSelect,
}: Options) {
  const [ref, { width, height }] = useSize<HTMLDivElement>(),
    id = useId()
  const [ix, set] = useState<number>()
  const W = width || 680,
    H = height || 320,
    sm = W < 450
  const l = sm ? 49 : 62,
    r = W - (sm ? 14 : 22),
    b = H - 48,
    t = 29
  const N = lines[0].y.length,
    e = x1 ?? N - 1
  const lims = lines.map((v) => minMax(v.y))
  const minY = Math.min(...lims.map((z) => z[0])),
    maxY = Math.max(...lims.map((z) => z[1]))
  const pad = (maxY - minY || Math.abs(maxY) || 1) * 0.1
  const low = min ?? (bars ? Math.min(minY, 0) : minY) - pad,
    high = max ?? (bars ? Math.max(maxY, 0) : maxY) + pad
  const y = (k: number) => clamp(b - ((k - low) / (high - low || 1)) * (b - t), t, b)
  const x = (i: number) => l + (r - l) * (bars ? (i + 0.5) / N : i / Math.max(1, N - 1))
  const val = (u: number) => (log ? 10 ** (x0 + u * (e - x0)) : x0 + (e - x0) * u)
  const steps = Math.min(8, Math.max(2, Math.floor((r - l) / (sm ? 63 : 83)))),
    ixLive = ix !== undefined && ix < N ? ix : null
  const ticks = integerTicks && N > 1 ? Math.min(steps, N - 1) : steps
  const tickAt = (i: number) =>
    integerTicks && N > 1 ? Math.round((i * (N - 1)) / ticks) / (N - 1) : i / ticks
  const X = (u: number) => (bars ? x(u * (N - 1)) : l + (r - l) * u)
  const vertical = tickValues(low, high, Math.max(3, Math.min(7, Math.floor((b - t) / 40))))
  const xTicks =
    log && e - x0 >= 2
      ? tickValues(x0, e, Math.min(steps, Math.floor(e - x0))).map((v) => (v - x0) / (e - x0))
      : Array.from({ length: ticks + 1 }, (_, i) => tickAt(i))
  // Center each label on its grid line, using the margins for long endpoint values.
  // The tabular font keeps number widths predictable. Prefer both ends if space is tight.
  const positions = xTicks.map((fract) => {
    const text = pretty(+val(fract).toPrecision(4))
    const half = text.length * (sm ? 3.55 : 3.9)
    const center = clamp(X(fract), half + 2, W - half - 2)
    return { fract, text, center, left: center - half, right: center + half }
  })
  let rightEdge = -Infinity
  const axis = positions.filter(({ left, right }, i) => {
    if (left < rightEdge + 6) return false
    if (i > 0 && i < positions.length - 1 && right + 6 > positions[positions.length - 1].left) return false
    rightEdge = right
    return true
  })
  const indexAt = (ev: React.PointerEvent) =>
    clamp(
      Math.round(
        ((ev.clientX - ev.currentTarget.getBoundingClientRect().left - l) / (r - l)) * (bars ? N : N - 1) -
          (bars ? 0.5 : 0),
      ),
      0,
      N - 1,
    )
  const getIndex = (ev: React.PointerEvent) => set(indexAt(ev))
  const dx = Math.max(1, Math.floor(N / Math.max(1, (r - l) * 1.4)))
  return (
    <>
      <div className="plot" ref={ref}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={getIndex}
          onPointerLeave={() => set(undefined)}
          onPointerDown={(ev) => {
            getIndex(ev)
            onSelect?.(indexAt(ev))
          }}
          role="img"
          aria-label={lines.map((o) => o.label).join(' / ')}
          fontSize={sm ? 10.5 : 11.5}
          fill="var(--muted)"
        >
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop stopColor={lines[0].color || colors[0]} stopOpacity=".18" />
              <stop offset="1" stopColor={lines[0].color || colors[0]} stopOpacity=".01" />
            </linearGradient>
          </defs>
          <text x={l} y="13">
            {yLabel}
          </text>
          {vertical.map((v, i) => {
            return (
              <g key={i}>
                <path d={`M${l} ${y(v)}H${r}`} stroke="var(--grid)" strokeDasharray={v === 0 ? '' : '3 4'} />
                <text textAnchor="end" x={l - 8} y={y(v) + 4}>
                  {pretty(v)}
                </text>
              </g>
            )
          })}
          {axis.map(({ fract, center, text }, i) => (
            <g key={i}>
              <path d={`M${X(fract)} ${t}V${b}`} stroke="var(--grid)" opacity=".7" strokeDasharray="3 4" />
              <text x={center} y={b + 20} textAnchor="middle">
                {text}
              </text>
            </g>
          ))}
          {high > 0 && low < 0 && (
            <path d={`M${l} ${y(0)}H${r}`} stroke="var(--edge-hover)" strokeWidth=".8" />
          )}
          <text textAnchor="middle" x={(r + l) / 2} y={H - 3}>
            {xLabel}
          </text>
          {lines.map((line, j) => {
            const c = line.color || colors[j % colors.length],
              v = line.y
            let path = ''
            for (let i = 0; i < N; i += dx) {
              let hi = v[i],
                lo = hi
              for (let f = i + 1; f < Math.min(i + dx, N); f++) {
                hi = Math.max(hi, v[f])
                lo = Math.min(lo, v[f])
              }
              const pos = x(i).toFixed(2),
                top = y(hi).toFixed(2)
              if (bars)
                path += 'M' + pos + ' ' + y(Math.min(lo, 0)).toFixed(2) + 'V' + y(Math.max(hi, 0)).toFixed(2)
              else {
                path += i === 0 ? 'M' + pos + ' ' + top : step ? 'H' + pos + 'V' + top : 'L' + pos + ' ' + top
                if (lo !== hi) path += 'V' + y(lo).toFixed(2)
              }
            }
            return (
              <g key={j}>
                {lines.length === 1 && !bars && (
                  <path d={path + 'L' + r + ' ' + b + 'H' + l + 'Z'} fill={'url(#' + id + ')'} />
                )}
                <path
                  d={path}
                  fill="none"
                  stroke={c}
                  strokeWidth={bars ? Math.max(0.9, ((r - l) / N) * 0.8) : N > 1500 ? 1.05 : 2.2}
                  strokeLinejoin="round"
                />
                {points &&
                  N <= 140 &&
                  Array.from(v, (k, i) => (
                    <circle
                      key={i}
                      cx={x(i)}
                      cy={y(k)}
                      r={N > 65 ? 2 : 3.5}
                      stroke="var(--paper)"
                      strokeWidth="1.5"
                      fill={c}
                    />
                  ))}
              </g>
            )
          })}
          {selected != null && selected >= 0 && selected < N && (
            <path d={`M${x(selected)} ${t}V${b}`} stroke="var(--accent)" opacity=".65" strokeWidth="1.5" />
          )}
          {ixLive != null && (
            <g pointerEvents="none">
              <path d={`M${x(ixLive)} ${t}V${b}`} stroke="var(--muted)" strokeDasharray="4 4" />
              {lines.map((line, j) => (
                <circle
                  key={j}
                  cx={x(ixLive)}
                  cy={y(line.y[ixLive])}
                  r={4}
                  fill={line.color || colors[j % colors.length]}
                  stroke="var(--paper)"
                  strokeWidth="1.5"
                />
              ))}
            </g>
          )}
        </svg>
        {ixLive != null && (
          <div
            className="plot-read"
            style={x(ixLive) > W * 0.5 ? { right: W - x(ixLive) + 10 } : { left: x(ixLive) + 10 }}
          >
            <b>
              {xLabel}　{pretty(val(ixLive / Math.max(1, N - 1)))}
            </b>
            {lines.map((line, j) => (
              <span key={j}>
                <i style={{ background: line.color || colors[j % colors.length] }} />
                {line.label}
                <strong>
                  {short(line.y[ixLive], digits)} {unit}
                </strong>
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="plot-keys">
        {lines.map((o, j) => (
          <span key={j}>
            <i style={{ background: o.color || colors[j % colors.length] }} />
            {o.label}
          </span>
        ))}
      </div>
    </>
  )
}
export function describe(y: ArrayLike<number>, digits = 3) {
  const [lo, hi] = minMax(y)
  return [short(lo, digits), short(hi, digits)].join(' ~ ')
}

import React, { useId, useState } from 'react'
import { clamp, short } from './dsp'
import { useSize } from './ui'
export const colors = ['#2364fa', '#06aa98', '#8854f0', '#f89835', '#e75a79', '#4873ad', '#49a8dc', '#c58447']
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
}: Options) {
  const [ref, { width, height }] = useSize<HTMLDivElement>(),
    id = useId()
  const [ix, set] = useState<number>()
  const W = width || 680,
    H = height || 320,
    sm = W < 450
  const l = sm ? 48 : 62,
    r = W - 23,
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
  const steps = sm ? 4 : 6,
    ixLive = ix !== undefined && ix < N ? ix : null
  const X = (u: number) => l + (r - l) * u
  const getIndex = (ev: React.PointerEvent) =>
    set(
      clamp(
        Math.round(
          ((ev.clientX - ev.currentTarget.getBoundingClientRect().left - l) / (r - l)) * (bars ? N : N - 1) -
            (bars ? 0.5 : 0),
        ),
        0,
        N - 1,
      ),
    )
  const dx = Math.max(1, Math.floor(N / Math.max(1, (r - l) * 1.4)))
  return (
    <>
      <div className="plot" ref={ref}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          onPointerMove={getIndex}
          onPointerLeave={() => set(undefined)}
          onPointerDown={getIndex}
          role="img"
          aria-label={lines.map((o) => o.label).join(' / ')}
          fontSize="11"
          fill="#75859f"
        >
          <defs>
            <linearGradient id={id} x2="0" y2="1">
              <stop stopColor={lines[0].color || colors[0]} stopOpacity=".15" />
              <stop offset="1" stopColor={lines[0].color || colors[0]} stopOpacity=".01" />
            </linearGradient>
          </defs>
          <text x={l} y="13">
            {yLabel}
          </text>
          {Array.from({ length: 6 }, (_, i) => {
            const v = low + ((high - low) * i) / 5
            return (
              <g key={i}>
                <path d={`M${l} ${y(v)}H${r}`} stroke="#dce4ef" strokeDasharray={i === 0 ? '' : '4 4'} />
                <text textAnchor="end" x={l - 8} y={y(v) + 4}>
                  {pretty(+v.toPrecision(3))}
                </text>
              </g>
            )
          })}
          {Array.from({ length: steps + 1 }, (_, i) => (
            <g key={i}>
              <path d={`M${X(i / steps)} ${t}V${b}`} stroke="#e8edf5" strokeDasharray="4 4" />
              <text x={X(i / steps)} y={b + 20} textAnchor={i === steps ? 'end' : i ? 'middle' : 'start'}>
                {pretty(+val(i / steps).toPrecision(4))}
              </text>
            </g>
          ))}
          {high > 0 && low < 0 && <path d={`M${l} ${y(0)}H${r}`} stroke="#b9c7dd" strokeDasharray="4 3" />}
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
                  strokeWidth={bars ? Math.max(0.9, ((r - l) / N) * 0.8) : N > 1500 ? 1.1 : 2.1}
                  strokeLinejoin="round"
                />
                {points &&
                  N <= 140 &&
                  Array.from(v, (k, i) => (
                    <circle key={i} cx={x(i)} cy={y(k)} r={N > 65 ? 2 : 3.5} stroke="white" fill={c} />
                  ))}
              </g>
            )
          })}
          {ixLive != null && (
            <g pointerEvents="none">
              <path d={`M${x(ixLive)} ${t}V${b}`} stroke="#446390" strokeDasharray="4 4" />
              {lines.map((line, j) => (
                <circle
                  key={j}
                  cx={x(ixLive)}
                  cy={y(line.y[ixLive])}
                  r={4}
                  fill={line.color || colors[j]}
                  stroke="white"
                />
              ))}
            </g>
          )}
        </svg>
        {ixLive != null && (
          <div
            className="plot-read"
            style={x(ixLive) > W * 0.55 ? { right: W - x(ixLive) + 9 } : { left: x(ixLive) + 9 }}
          >
            <b>
              {xLabel}　{pretty(val(ixLive / Math.max(1, N - 1)))}
            </b>
            {lines.map((line, j) => (
              <span key={j}>
                {line.label}　{short(line.y[ixLive], digits)} {unit}
              </span>
            ))}
          </div>
        )}
      </div>
      <div className="plot-keys">
        {lines.map((o, j) => (
          <span key={j}>
            <i style={{ background: o.color || colors[j] }} />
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

import React, { useEffect, useMemo, useState, useRef } from 'react'
import {
  ChartNoAxesCombined,
  Crosshair,
  Download,
  Expand,
  Minimize,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { type Analysis, clamp, metric, hz, num, short, dbp, resolvedTone } from './dsp'
import { IconBtn, Seg, useSize, save, baseName, type Notify } from './ui'

function trace(
  a: { spectrum: Float64Array },
  lo: number,
  hi: number,
  x: (v: number) => number,
  y: (v: number) => number,
  scale: number,
) {
  // Preserve extremes per subpixel bucket, including narrow spurs.
  let path = '',
    last = -1,
    max = -Infinity,
    min = Infinity,
    prevX = 0
  const flush = () => {
    if (last < 0) return
    path += (path ? ' L' : 'M') + prevX.toFixed(2) + ' ' + y(max).toFixed(2)
    if (min !== max) path += 'V' + y(min).toFixed(2)
  }
  for (let i = lo; i <= hi; i++) {
    const X = x(i),
      b = Math.floor(X * scale)
    if (b !== last) {
      flush()
      last = b
      prevX = X
      max = -Infinity
      min = Infinity
    }
    const v = a.spectrum[i]
    max = Math.max(max, v)
    min = Math.min(min, v)
  }
  flush()
  return path
}
function niceTicks(from: number, to: number, n: number) {
  const u = (to - from) / n,
    order = 10 ** Math.floor(Math.log10(u))
  const delta = ([1, 2, 2.5, 5, 10].find((v) => v * order >= u) ?? 10) * order
  let t = Math.ceil(from / delta - 1e-7) * delta
  const values = []
  while (t <= to + delta * 1e-6 && values.length < 26) {
    values.push(t)
    t += delta
  }
  return values
}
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
  const [full, setFull] = useState(false),
    [scale, choose] = useState('linear')
  const log = scale === 'log'
  const [density, setDensity] = useState(false)
  const dbOffset = density ? -dbp(a.df * a.enbw) : 0
  const unitY = density ? 'dBFS/Hz' : 'dBFS'
  const highest = Math.max(
    a.tones[0].db,
    a.spectrum[a.globalPeak],
    compare?.spectrum[compare.globalPeak] ?? -Infinity,
  )
  const top = Math.ceil((dbOffset + Math.max(0, highest - 0.00001)) / 20) * 20
  const spanY = depth
  const bottom = top - spanY
  const [area, setArea] = useState<[number, number] | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [locked, lock] = useState(false)
  const drag = useRef<number | null>(null)
  const [rubber, setRubber] = useState<number | null>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [holder, { width: width0, height: height0 }] = useSize<HTMLDivElement>()
  const W = width0 || 800,
    H = height0 || 360
  const limit = band ? (multi?.hi ?? a.last) : a.half
  const startBand = band && multi ? multi.lo : 0
  const lo = clamp(area?.[0] ?? startBand, Math.max(startBand, log ? 1 : 0), limit - 2),
    hi = clamp(area?.[1] ?? limit, lo + 1, limit)
  const small = W < 540
  const pad = { l: small ? 43 : 56, r: small ? 17 : 28, t: small ? 28 : 31, b: small ? 39 : 44 }
  const w = W - pad.l - pad.r,
    h = H - pad.t - pad.b,
    bot = H - pad.b,
    end = W - pad.r
  const x = (i: number) =>
    pad.l + w * (log ? Math.log(Math.max(i, lo) / lo) / Math.log(hi / lo) : (i - lo) / (hi - lo))
  const y = (v: number) => pad.t + h * clamp((top - v - dbOffset) / spanY, 0, 1)
  const tagDb = (tone: Analysis['tones'][number]) => (density ? a.spectrum[tone.bin] : tone.db)
  const binAt = (px: number) => {
    const ratio = clamp((px - pad.l) / w, 0, 1)
    return clamp(Math.round(log ? lo * Math.pow(hi / lo, ratio) : lo + (hi - lo) * ratio), lo, hi)
  }
  const path = useMemo(() => trace(a, lo, hi, x, y, 1.65), [a, lo, hi, W, H, log, top, dbOffset, spanY])
  const overlay = useMemo(
    () =>
      reference
        ? trace({ ...a, spectrum: reference }, lo, hi, x, y, 1.4)
        : compare && trace(compare, lo, hi, x, y, 1.4),
    [reference, a, compare, lo, hi, W, H, log, top, dbOffset, spanY],
  )
  const freq = hi * a.df,
    unit = freq >= 1e9 ? 'GHz' : freq >= 1e6 ? 'MHz' : freq >= 1e3 ? 'kHz' : 'Hz'
  const div = { GHz: 1e9, MHz: 1e6, kHz: 1e3, Hz: 1 }[unit]
  const ticks = log
    ? Array.from({ length: small ? 5 : 8 }, (_, j) => lo * Math.pow(hi / lo, j / (small ? 4 : 7)))
    : niceTicks((lo * a.df) / div, (hi * a.df) / div, small ? 5 : w > 650 ? 11 : 7).map(
        (v) => (v * div) / a.df,
      )
  // Prefer whole dB steps even for 180 dB plots, and keep the two endpoints.
  const divisions =
    (h < 195 ? [4, 5, 3] : h < 230 ? [6, 5, 4] : [8, 9, 7, 6, 5, 4]).find((n) => spanY % (n * 5) === 0) ?? 4
  const Yticks = Array.from({ length: divisions + 1 }, (_, i) => top - (i * spanY) / divisions)
  let edge = -Infinity,
    previous = ''
  const xLabels = ticks.map((t) => {
    const v = (t * a.df) / div
    const label = log || (v !== 0 && Math.abs(v) < 0.00001) ? String(+v.toPrecision(3)) : short(v, 6)
    const half = label.length * (small ? 3.45 : 3.85)
    const at = clamp(x(t), half + 2, W - half - 3)
    if (at - half < edge + 5 || previous === label) return null
    edge = at + half
    previous = label
    return (
      <text x={at} y={bot + 19} textAnchor="middle">
        {label}
      </text>
    )
  })
  const cross = cursor != null && cursor >= lo && cursor <= hi ? cursor : null
  const zoom = (factor: number) => {
    const span = hi - lo
    if (factor > 1 && span * factor >= limit - startBand) {
      setArea(null)
      return
    }
    const mid = cross ?? (a.peak >= lo && a.peak <= hi ? a.peak : Math.round((lo + hi) / 2))
    const newSpan = clamp(Math.round(span * factor), Math.min(10, limit - startBand), limit - startBand)
    const l = clamp(Math.round(mid - newSpan / 2), startBand, limit - newSpan)
    setArea([l, l + newSpan])
    setCursor(null)
    lock(false)
  }
  const reset = () => {
    setArea(null)
    setCursor(null)
    lock(false)
    drag.current = null
    setRubber(null)
  }
  useEffect(reset, [a, band, log, multi])
  useEffect(() => {
    if (!focus || focus.bin > limit || focus.bin < startBand) return
    const bin = focus.bin,
      pad = Math.max(18, 4 * a.radius)
    setArea([Math.max(0, bin - pad), Math.min(limit, bin + pad)])
    setCursor(bin)
    lock(true)
    svgRef.current?.closest('.scope')?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [focus])
  useEffect(() => {
    if (!full) return
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFull(false)
    }
    document.addEventListener('keydown', key)
    const old = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', key)
      document.body.style.overflow = old
    }
  }, [full])
  const coords = (e: React.PointerEvent<SVGSVGElement>) =>
    binAt(e.clientX - e.currentTarget.getBoundingClientRect().left)
  const f0 = a.tones[0]
  const primary = !multi && resolvedTone(f0) && a.max - a.min > 1e-14 && a.peak >= lo && a.peak <= hi
  const peakX = clamp(x(a.peak) + (x(a.peak) > end - 149 ? -146 : 10), pad.l, end - 139)
  const peakY = clamp(y(tagDb(f0)) - 10, pad.t - 9, bot - 44)
  const touchesPeak = (cx: number, cy: number) =>
    primary && w > 140 && cx > peakX - 16 && cx < peakX + 153 && cy > peakY - 12 && cy < peakY + 56
  const tags = a.tones
    .slice(1)
    .filter((t) => resolvedTone(t) && t.bin >= lo && t.bin <= hi && tagDb(t) + dbOffset > bottom + 8)
  const chosen: typeof tags = []
  for (const t of tags.slice().sort((l, r) => r.db - l.db)) {
    if (
      Math.abs(x(t.bin) - x(a.peak)) > 20 &&
      !touchesPeak(x(t.bin), y(tagDb(t)) - 18) &&
      !chosen.some(
        (other) => Math.abs(x(t.bin) - x(other.bin)) < 32 && Math.abs(y(tagDb(other)) - y(tagDb(t))) < 42,
      )
    )
      chosen.push(t)
  }
  // Dock the bandwidth label next to its line and below any marker that would cover it.
  const bwX = x(a.last) + (x(a.last) > end - 29 ? -16 : 16)
  let bwY = pad.t + 15
  while (
    bwY < bot - 15 &&
    (touchesPeak(bwX, bwY - 4) ||
      (markers && chosen.some((t) => Math.abs(x(t.bin) - bwX) < 30 && Math.abs(y(tagDb(t)) - 14 - bwY) < 20)))
  )
    bwY += 18
  const glow = 'fill-' + id,
    clip = 'bound-' + id
  const tagsMulti: { bin: number; level: number; label: string; tone: boolean; dx: number; dy: number }[] = []
  if (multi) {
    const labels = multi.products.filter((v) => v.kind === 'F' || v.kind === 'IM3' || v.kind === 'IM2')
    for (const v of labels) {
      if (!Number.isFinite(v.db) || v.bin < lo || v.bin > hi || v.db < bottom + 4) continue
      const tone = v.kind === 'F'
      const dx = clamp(x(v.bin), pad.l + 15, end - 15)
      let dy = clamp(y(v.db) - 22, pad.t - 10, bot - 20)
      for (
        let j = 0;
        j < 4 && tagsMulti.some((t) => Math.abs(t.dx - dx) < 36 && Math.abs(t.dy - dy) < 21);
        j++
      )
        dy += 22
      if (dy > bot - 10 || (!tone && tagsMulti.length > 12)) continue
      tagsMulti.push({ bin: v.bin, level: v.db, label: tone ? v.label : v.kind, tone, dx, dy })
    }
  }
  return (
    <section className={'scope' + (full ? ' fullscreen' : '')} aria-label="输出频谱图">
      <header className="scope-head">
        <h3>
          <ChartNoAxesCombined />
          输出频谱
          <span className="scope-meta">
            {num(a.p.n)} 点 · {a.p.win}
          </span>
        </h3>
        <div className="scope-toolbar">
          {!reference && (id === 'primary' || id === 'export') && (
            <button
              type="button"
              aria-label="功率谱密度"
              aria-pressed={density}
              className="psd-btn"
              title="显示功率谱密度 dBFS/Hz，基波标注保留积分电平"
              onClick={() => setDensity(!density)}
            >
              PSD
            </button>
          )}
          <Seg
            small
            active={scale}
            set={choose}
            items={[
              ['linear', '线性'],
              ['log', '对数'],
            ]}
          />
          <i className="sep" />
          <IconBtn label="放大频谱" cls="scope-zoom" disabled={hi - lo <= 10} action={() => zoom(0.5)}>
            <ZoomIn />
          </IconBtn>
          <IconBtn label="缩小频谱" cls="scope-zoom" disabled={!area} action={() => zoom(2)}>
            <ZoomOut />
          </IconBtn>
          <IconBtn label="重置视图" action={reset}>
            <RotateCcw />
          </IconBtn>
          <i className="sep" />
          <IconBtn label="下载频谱图 PNG" action={() => exportPlot(id, a, 'png', notify)}>
            <Download />
          </IconBtn>
          <IconBtn label={full ? '退出全屏' : '全屏查看'} action={() => setFull(!full)}>
            {full ? <Minimize /> : <Expand />}
          </IconBtn>
        </div>
      </header>
      <div className="scope-plot" ref={holder}>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          id={'spectrum-' + id}
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={f0.empty ? 'FFT 频谱，未检出基波' : 'FFT 频谱，峰值频率 ' + hz(f0.freq)}
          fontFamily="Inter, Arial, Microsoft YaHei, sans-serif"
          fontSize={small ? 10.5 : 11.5}
          fill="#a4b9d5"
          onDoubleClick={reset}
          onPointerDown={(e) => {
            if (e.button !== 0) return
            const i = coords(e)
            drag.current = i
            setRubber(i)
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const i = coords(e)
            if (drag.current !== null) setRubber(i)
            if (!locked) setCursor(i)
          }}
          onPointerUp={(e) => {
            const left = drag.current,
              j = coords(e)
            if (left !== null && Math.abs(x(left) - x(j)) > 6 && Math.abs(left - j) >= 5) {
              setArea([Math.min(left, j), Math.max(left, j)])
              lock(false)
              setCursor(null)
            } else {
              lock(!locked)
              setCursor(locked ? null : j)
            }
            drag.current = null
            setRubber(null)
          }}
          onPointerCancel={() => {
            drag.current = null
            setRubber(null)
          }}
          onPointerLeave={() => {
            if (!locked) setCursor(null)
          }}
        >
          <defs>
            <linearGradient id={glow} x1="0" y1="0" x2="0" y2="1" gradientUnits="objectBoundingBox">
              <stop offset="0" stopColor="#55cffd" stopOpacity=".5" />
              <stop offset=".72" stopColor="#2c90ed" stopOpacity=".32" />
              <stop offset="1" stopColor="#265cff" stopOpacity=".06" />
            </linearGradient>
            <linearGradient
              id={'stroke-' + id}
              x1="0"
              y1={pad.t}
              x2="0"
              y2={bot}
              gradientUnits="userSpaceOnUse"
            >
              <stop stopColor="#8de9ff" />
              <stop offset=".65" stopColor="#56ceff" />
              <stop offset=".86" stopColor="#3f9fff" />
              <stop offset="1" stopColor="#3974e4" />
            </linearGradient>
            <clipPath id={clip}>
              <rect x={pad.l} y={pad.t - 2} width={w + 0.5} height={h + 2} />
            </clipPath>
          </defs>
          <rect width={W} height={H} fill="#0e1c33" />
          <text x={pad.l} y={14} fontWeight="500" fill="#9eb2ce">
            {unitY}
          </text>
          {Yticks.map((v) => (
            <g key={v}>
              <line
                x1={pad.l}
                y1={y(v - dbOffset)}
                x2={end}
                y2={y(v - dbOffset)}
                stroke="#253851"
                strokeWidth=".85"
                strokeDasharray={v === top || v === bottom ? '' : '4 4'}
              />
              <text x={pad.l - 11} textAnchor="end" y={y(v - dbOffset) + 3.8}>
                {v}
              </text>
            </g>
          ))}
          {ticks.map((t, i) => (
            <g key={t}>
              <line
                x1={x(t)}
                y1={pad.t}
                x2={x(t)}
                y2={bot}
                stroke="#233750"
                strokeWidth=".8"
                strokeDasharray="4 4"
              />
              {xLabels[i]}
            </g>
          ))}
          <text x={pad.l + w / 2} y={H - 2} textAnchor="middle" fontWeight="500" fill="#afc0d8">
            频率 ({unit})
          </text>
          <g clipPath={'url(#' + clip + ')'}>
            {multi && !band && multi.hi > lo && multi.lo < hi && (
              <rect
                x={x(Math.max(lo, multi.lo))}
                y={pad.t}
                width={x(Math.min(hi, multi.hi)) - x(Math.max(lo, multi.lo))}
                height={h}
                fill="#2288fe"
                opacity=".12"
              />
            )}
            {!multi && a.p.osr > 1 && !band && a.last > lo && a.last < hi && (
              <>
                <rect x={pad.l} y={pad.t} width={x(a.last) - pad.l} height={h} fill="#2288fe" opacity=".12" />
                <path d={'M' + x(a.last) + ' ' + pad.t + 'V' + bot} stroke="#7e94fa" strokeDasharray="5 4" />
                {bwY < bot - 15 && (
                  <text
                    x={bwX}
                    y={bwY}
                    textAnchor="middle"
                    fill="#afbdff"
                    stroke="#0e1c33"
                    strokeWidth={3}
                    paintOrder="stroke"
                  >
                    BW
                  </text>
                )}
              </>
            )}
            <path
              d={path + ' L' + x(hi) + ' ' + bot + ' L' + x(lo) + ' ' + bot + 'Z'}
              fill={'url(#' + glow + ')'}
            />
            <path d={path} fill="none" stroke="#2076ee" strokeOpacity=".24" strokeWidth="2.7" />
            <path
              d={path}
              fill="none"
              data-trace=""
              stroke={'url(#stroke-' + id + ')'}
              strokeOpacity=".94"
              strokeWidth=".9"
              strokeLinejoin="round"
            />
            {overlay && (
              <path
                d={overlay}
                stroke="#cc91ff"
                strokeWidth={reference ? 2 : 0.9}
                opacity={reference ? 1 : 0.74}
                fill="none"
              />
            )}
            {floor && Number.isFinite(a.floor) && (
              <g>
                <line
                  x1={pad.l}
                  y1={y(a.floor)}
                  x2={end}
                  y2={y(a.floor)}
                  stroke="#c6a6ff"
                  strokeDasharray="6 5"
                  strokeWidth="1.5"
                />
                <text
                  x={end - 3}
                  y={y(a.floor) - 7}
                  fontWeight={600}
                  textAnchor="end"
                  fill="#e1ceff"
                  stroke="#0e1c33"
                  strokeWidth="3"
                  paintOrder="stroke"
                >
                  {metric(a.floor + dbOffset, 1)} {unitY}
                </text>
              </g>
            )}
          </g>
          {tagsMulti.map((t) => (
            <g key={t.bin} fill={t.tone ? '#59ead4' : '#ffc16a'}>
              <path
                d={`M${x(t.bin)} ${y(t.level)}L${t.dx} ${t.dy}`}
                stroke={t.tone ? '#59ead4' : '#ffc16a'}
                fill="none"
              />
              <circle cx={x(t.bin)} cy={y(t.level)} r={3} />
              <rect
                x={t.dx - 15}
                y={t.dy - 9}
                width="30"
                height="18"
                rx="4"
                fill={t.tone ? '#104547' : '#513628'}
              />
              <text x={t.dx} y={t.dy + 3.5} textAnchor="middle" fontWeight={650}>
                {t.label}
              </text>
            </g>
          ))}
          {primary && (
            <g>
              <line
                x1={x(a.peak)}
                y1={y(tagDb(f0))}
                x2={x(a.peak)}
                y2={y(Math.max(bottom - dbOffset + 2, a.spectrum[Math.max(1, a.peak - a.radius - 4)]))}
                stroke="#51e1d8"
                strokeWidth="1.7"
              />
              <circle cx={x(a.peak)} cy={y(tagDb(f0))} r="6" fill="#3be6c3" opacity=".18" />
              <circle
                cx={x(a.peak)}
                cy={y(tagDb(f0))}
                r="3.6"
                fill="#4be4ca"
                stroke="#c5fff4"
                strokeWidth="1"
              />
              {w > 140 && (
                <g transform={`translate(${peakX} ${peakY})`}>
                  <rect width="137" height="44" rx="7" fill="#103442" stroke="#246661" />
                  <text x="10" y="17" fill="#59ead4" fontWeight="640" fontSize="12">
                    {'F1  ·  ' + hz(f0.freq, 4)}
                  </text>
                  <text x="10" y="34" fill="#d9efef" fontSize="11.5">
                    {density ? '积分 ' : ''}
                    {metric(f0.db)} dBFS
                  </text>
                </g>
              )}
            </g>
          )}
          {markers &&
            chosen.map((t) => (
              <g key={t.order} transform={`translate(${x(t.bin)} ${y(tagDb(t))})`}>
                <line
                  y1={0}
                  y2={Math.max(0, y(a.spectrum[Math.min(a.half, t.bin + 6)]) - y(tagDb(t)))}
                  stroke="#ffbb62"
                  strokeWidth="1.4"
                />
                <circle r="3" fill="#ffc574" stroke="#ffe5b9" />
                <rect x="-13" y="-27" width="26" height="18" rx="4" fill="#3b3028" stroke="#684a29" />
                <text y="-14.2" textAnchor="middle" fontWeight="600" fill="#ffce87" fontSize="11">
                  H{t.order}
                </text>
              </g>
            ))}
          {rubber !== null && drag.current !== null && (
            <rect
              data-transient=""
              x={x(Math.min(rubber, drag.current))}
              width={Math.abs(x(drag.current) - x(rubber))}
              y={pad.t}
              height={h}
              fill="#5597ff"
              opacity=".25"
            />
          )}
          {cross !== null && (
            <g data-transient="" pointerEvents="none">
              <path
                d={`M${x(cross)} ${pad.t}V${bot}M${pad.l} ${y(a.spectrum[cross])}H${end}`}
                stroke="#99afca"
                strokeWidth=".8"
                strokeDasharray="4 3"
              />
              <circle cx={x(cross)} cy={y(a.spectrum[cross])} r="3.5" stroke="#e6f6ff" fill="#258aed" />
              <g
                transform={`translate(${clamp(x(cross) + (x(cross) > end - 170 ? -166 : 10), pad.l, end - 156)} ${clamp(y(a.spectrum[cross]) - 85, pad.t, bot - 71)})`}
              >
                <rect width="155" height="70" rx="6" fill="#f4f8ff" stroke="#d2e2ff" />
                <text x="11" y="20" fontWeight="600" fill="#182c45">
                  {hz(cross * a.df, 5)}
                </text>
                <text x="11" y="40" fontWeight="600" fill="#2158ed">
                  {metric(a.spectrum[cross] + dbOffset)} {unitY}
                </text>
                <text x="11" y="58" fill="#526788" fontSize="10.5">
                  Bin {cross}
                  {a.max > a.min && (multi ? Number.isFinite(multi.reference) : !a.reason && resolvedTone(f0))
                    ? ' · ' + metric(a.spectrum[cross] - (multi?.reference ?? f0.db), 1) + ' dBc'
                    : ''}
                </text>
              </g>
            </g>
          )}
        </svg>
      </div>
      <footer className="scope-foot">
        <div>
          <span>
            <i />
            信号谱
          </span>
          <span>
            <i />
            {multi ? '载波' : '基波'}
          </span>
          {(markers || multi) && (
            <span>
              <i />
              {multi ? '互调' : '谐波'}
            </span>
          )}
          {reference && (
            <span className="overlay-key">
              <i />
              理论
            </span>
          )}
          {compare && (
            <span className="overlay-key" title={compare.source.alias || compare.source.name}>
              <i />
              对照
            </span>
          )}
        </div>
        <span className="freq-note">
          {locked ? (
            <>
              <Crosshair size={13} /> {focus?.bin === cross ? focus.title + ' · ' : ''}单击解锁
            </>
          ) : area ? (
            '双击重置'
          ) : (
            (a.frames > 1 ? a.frames + ' 段 · ' : '') + 'Δf = ' + hz(a.df, 2)
          )}
        </span>
      </footer>
    </section>
  )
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

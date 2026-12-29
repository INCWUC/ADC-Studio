import { memo, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  ChartScatter,
  Check,
  ChevronDown,
  Crosshair,
  Download,
  FileSpreadsheet,
  Image,
  PenLine,
  Plus,
} from 'lucide-react'
import { clamp, hz } from './dsp'
import { Pop, Seg, Select, useSize, useToolState, saveCSV, type Notify } from './ui'
import { PointStrip } from './designCompare'
import { DesignSummary } from './benchmarkView'
import {
  type Axis,
  type Benchmark,
  axes,
  axisLabels,
  benchmarkRows,
  concise,
  designIndex,
  designLetter,
  designList,
  designTable,
  maxDesigns,
  selectDesign,
} from './benchmark'
import { diamond, pointInk, scales, tick, xTitle, type Dot } from './mapPlot'
import { exportMap } from './mapExport'
import {
  color,
  description,
  families,
  displayFamily,
  papers,
  dimensions,
  quantity,
  rate,
  units,
  interval,
  presets,
  convertUnit,
  type Bounds,
  type Dimension,
  type Family,
  type Paper,
} from './survey'

type Ranges = Record<Dimension, Bounds>

function RangeFilter({
  dimension: d,
  value,
  change,
}: {
  dimension: Dimension
  value: Bounds
  change: (r: Bounds) => void
}) {
  const label = quantity[d]
  const choices = presets(d)
  const available = units(d)
  const { low, high, error, active } = interval(value)
  const selected = value.custom
    ? -1
    : choices.findIndex((r) => {
        const other = interval(r)
        return active === other.active && low === other.low && high === other.high
      })
  const limits = (r: Bounds, i: number): [number, string] => [
    i,
    i === 0
      ? '不限'
      : (!r.min ? '≤ ' + r.max : !r.max ? '≥ ' + r.min : r.min + '–' + r.max) + ' ' + available[r.unit],
  ]
  const field = (key: 'min' | 'max', name: string) => (
    <input
      inputMode="decimal"
      placeholder={name}
      aria-label={label + name}
      value={value[key]}
      aria-invalid={!!error}
      aria-describedby={error ? 'error-' + d : undefined}
      onChange={(e) => change({ ...value, custom: true, [key]: e.target.value })}
    />
  )
  return (
    <div role="group" className="survey-range" aria-label={label} data-custom={selected < 0}>
      <b>{label}</b>
      <Select
        label={label + '范围'}
        items={[...choices.map(limits), [-1, '自定义']]}
        value={selected}
        change={(i) => change(i < 0 ? { ...value, custom: true } : choices[i])}
      />
      <div className={'range-bounds' + (error ? ' invalid' : active ? ' active' : '')}>
        {field('min', '下限')}
        <span>–</span>
        {field('max', '上限')}
        <Select
          label={label + '单位'}
          items={available.map((label, i) => [i, label] as [number, string])}
          value={value.unit}
          change={(unit) => change(convertUnit(value, unit))}
        />
      </div>
      {error && (
        <span role="alert" id={'error-' + d}>
          {label}
          {error}
        </span>
      )}
    </div>
  )
}
export function RangeFilters({ ranges, update }: { ranges: Ranges; update: (v: Ranges) => void }) {
  return (
    <div className="survey-ranges">
      {dimensions.map((d) => (
        <RangeFilter key={d} dimension={d} value={ranges[d]} change={(v) => update({ ...ranges, [d]: v })} />
      ))}
    </div>
  )
}

const common: Family[] = ['SS', 'SAR', 'NS-SAR', 'Pipeline', 'ΣΔ', 'Flash', 'VCO', 'TI', '其他']
const extra = families.filter((tag) => !common.includes(tag))

export function FamilyFilters({
  active,
  select,
  all,
  match,
}: {
  active: Family[]
  select: (v: Family[]) => void
  all: boolean
  match: (v: boolean) => void
}) {
  const [more, expand] = useState(false)
  const button = (tag: Family) => {
    const on = active.includes(tag)
    return (
      <button
        key={tag}
        className={!more && !on && ['Flash', 'TI', 'VCO', '其他'].includes(tag) ? 'map-secondary' : undefined}
        title={description(tag)}
        aria-pressed={on}
        style={{ '--family': color(tag) } as CSSProperties}
        onClick={() => select(on ? active.filter((t) => t !== tag) : [...active, tag])}
      >
        {on ? <Check aria-hidden="true" /> : <i />}
        {tag}
      </button>
    )
  }
  return (
    <div className="map-keys" role="group" aria-label="按架构筛选">
      <b>ADC 类型</b>
      <button aria-pressed={!active.length} onClick={() => select([])}>
        全部
      </button>
      {common.map(button)}
      {extra.filter((tag) => more || active.includes(tag)).map(button)}
      <button className="map-more" aria-expanded={more} onClick={() => expand(!more)}>
        {more ? '收起' : '更多'}
        <ChevronDown aria-hidden="true" />
      </button>
      {active.length > 1 ? (
        <Select
          label="类型匹配方式"
          value={all ? 'all' : 'any'}
          items={[
            ['any', '任一类型'],
            ['all', '同时满足'],
          ]}
          change={(v) => match(v === 'all')}
        />
      ) : (
        <span>可多选</span>
      )}
    </div>
  )
}

const DotLayer = memo(function DotLayer({
  dots,
  active,
  lit,
  filtered,
  small,
  show,
  point,
}: {
  dots: Dot[]
  active: Family[]
  lit: boolean
  filtered: boolean
  small: boolean
  show: (p: Paper) => void
  point: (dot: Dot | null) => void
}) {
  const highlight = filtered && lit
  const r = lit ? (small ? 3.3 : 4.2) + (highlight ? (dots.length < 50 ? 1.5 : 0.5) : 0) : small ? 2.3 : 3.1
  return (
    <g
      className={lit ? 'map-lit' : 'map-muted'}
      stroke={lit ? 'var(--paper)' : 'none'}
      strokeWidth={highlight ? 1.1 : 0.7}
      fill={lit ? undefined : 'var(--quiet)'}
      pointerEvents={lit ? 'auto' : 'none'}
    >
      {dots.map((dot) => {
        const { p, cx, cy } = dot
        const ink = lit ? color(displayFamily(p, active)) : undefined
        return (
          <circle
            key={p.index}
            data-record={p.index}
            cx={cx}
            cy={cy}
            r={r}
            fill={ink}
            onMouseEnter={lit ? () => point(dot) : undefined}
            onMouseLeave={lit ? () => point(null) : undefined}
            onClick={
              lit
                ? () => {
                    point(null)
                    show(p)
                  }
                : undefined
            }
          />
        )
      })}
    </g>
  )
})

export function Scatter({
  list,
  active,
  ranges,
  show,
  bench,
  peers,
  edit,
  add,
  update,
  notify,
}: {
  bench: Benchmark
  peers: Paper[]
  edit: () => void
  add: () => void
  update: (b: Benchmark) => void
  notify: Notify
  list: Paper[]
  active: Family[]
  ranges: Ranges
  show: (p: Paper) => void
}) {
  const [axis, change] = useToolState<Axis>('map-y', 'sndr')
  const [xAxis, setX] = useToolState<Dimension>('map-x', 'bw')
  const [holder, { width, height }] = useSize<HTMLDivElement>()
  const [hover, point] = useState<Dot | null>(null)
  const W = width || 850,
    H = height || 380,
    small = W < 470
  const { design } = bench
  const points = designList(bench)
  const refIndex = designIndex(bench)
  const select = (index: number) => {
    if (index !== refIndex) update(selectDesign(bench, index))
  }
  useEffect(() => {
    if (!design) return
    const id = requestAnimationFrame(() => {
      const plot = holder.current
      if (plot && plot.getBoundingClientRect().bottom > innerHeight) {
        plot.scrollIntoView({ block: 'nearest', behavior: 'instant' })
      }
    })
    return () => cancelAnimationFrame(id)
  }, [design, holder])
  const { dots, value, log, L, R, T, B, x, y, xTicks, yTicks, xStep, marker, markers, labels, status } =
    useMemo(() => scales(axis, xAxis, W, H, bench), [axis, xAxis, W, H, bench])
  const { lit, muted } = useMemo(() => {
    const matches = new Set(list)
    const lit: Dot[] = [],
      muted: Dot[] = []
    for (const dot of dots) (matches.has(dot.p) ? lit : muted).push(dot)
    return { lit, muted }
  }, [dots, list])
  const filtered =
    list.length !== papers.length || !!active.length || dimensions.some((d) => interval(ranges[d]).active)
  const missing = list.length - lit.length
  const invalid = dimensions.some((d) => interval(ranges[d]).error)
  const band = interval(ranges[xAxis])
  const left = x(band.low),
    right = x(band.high)
  const name = axisLabels[axis].split(' (')[0]
  const stats = '匹配 ' + list.length + ' 条 · ' + (filtered ? '点亮 ' : '绘制 ') + lit.length + ' 个点'
  const cross = hover && lit.includes(hover) ? hover : null
  const layer = { active, filtered, small, show, point }
  const plot = (format: 'png' | 'svg') =>
    exportMap({ axis, xAxis, list, active, bench, band, filtered }, format, notify)
  return (
    <section className="card panel map-panel">
      <header>
        <h3>
          <ChartScatter />
          性能分布
        </h3>
        <div className="map-stats" role="status">
          <span>
            匹配 <b>{list.length}</b> 条
          </span>
          <span>
            {filtered ? '点亮' : '绘制'} <b>{lit.length}</b> 个点
          </span>
          {missing > 0 && (
            <span className="metric-missing" title={missing + ' 条缺少' + name}>
              <i>缺 {missing} 条</i>
              <span>
                {missing} 条缺少{(name === '功耗' ? '' : ' ') + name}
              </span>
            </span>
          )}
        </div>

        <div className="design-actions">
          <button className={'button sm map-design-btn' + (design ? '' : ' primary')} onClick={edit}>
            {design ? <PenLine /> : <Crosshair />}
            {design ? '编辑设计点' : '我的 ADC'}
          </button>
          {design && (
            <button
              className="button sm primary add-design"
              aria-label="新增设计点"
              disabled={points.length >= maxDesigns}
              title={points.length >= maxDesigns ? '已达 6 个设计点，请先移除一个' : '新增设计点'}
              onClick={add}
            >
              <Plus />
              <span>新增设计</span>
            </button>
          )}
        </div>
        <div className="map-axes">
          <Seg<Dimension>
            active={xAxis}
            set={setX}
            items={[
              ['bw', '带宽'],
              ['fs', '采样率'],
            ]}
          />
          <Select
            label="纵轴"
            value={axis}
            change={change}
            items={axes.map((k) => [k, axisLabels[k]] as [Axis, string])}
          />
          <Pop
            id="map-download"
            button={(open) => (
              <button
                className="button sm"
                aria-label="导出性能地图"
                title="导出性能地图"
                aria-expanded={open}
              >
                <Download />
              </button>
            )}
          >
            {(done) => (
              <>
                <button
                  disabled={invalid || (!lit.length && !markers.length)}
                  onClick={() => {
                    done()
                    plot('svg')
                  }}
                >
                  <PenLine />
                  矢量图 · SVG
                </button>
                <button
                  disabled={invalid || (!lit.length && !markers.length)}
                  onClick={() => {
                    done()
                    plot('png')
                  }}
                >
                  <Image />
                  高清图 · PNG
                </button>
                {bench.group && (
                  <button
                    onClick={() => {
                      done()
                      saveCSV('ADC_designs.csv', designTable(bench))
                    }}
                  >
                    <FileSpreadsheet />
                    设计对比 · CSV
                  </button>
                )}
                {design && (
                  <button
                    disabled={invalid}
                    onClick={() => {
                      done()
                      saveCSV('ADC_benchmark.csv', benchmarkRows(design, peers, bench.factor))
                    }}
                  >
                    <FileSpreadsheet />
                    相近工况 · CSV
                  </button>
                )}
              </>
            )}
          </Pop>
        </div>
      </header>
      {bench.group && <PointStrip bench={bench} axis={axis} status={status} select={select} />}
      {design && <DesignSummary bench={bench} peers={peers} axis={axis} update={update} edit={edit} />}

      <div className="scatter" ref={holder} data-filtered={filtered}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          fontSize={small ? 10.5 : 12}
          fill="var(--muted)"
          onMouseLeave={() => point(null)}
          aria-label="ADC 性能散点图"
          role="img"
        >
          <desc>
            {quantity[xAxis]}与{name}，{stats}。点选彩色圆点查看详情，也可在下方文献记录中查看。
          </desc>
          <text x={L} y="11">
            {axisLabels[axis]}
          </text>
          {xTicks.map((t, j) => (
            <g key={t}>
              <path d={`M${x(t)} ${T}V${B}`} stroke="var(--grid)" opacity=".8" strokeDasharray="4 4" />
              {j % xStep === 0 && (
                <text x={x(t)} y={B + 19} textAnchor="middle">
                  {tick(t)}
                </text>
              )}
            </g>
          ))}
          {yTicks.map((v) => (
            <g key={v}>
              <path d={`M${L} ${y(v)}H${R}`} stroke="var(--grid)" strokeDasharray="4 4" />
              <text textAnchor="end" x={L - 9} y={y(v) + 4}>
                {log ? '1e' + v : v}
              </text>
            </g>
          ))}
          <text textAnchor="middle" x={(R + L) / 2} y={H - 2}>
            {xTitle(xAxis)}
          </text>
          {band.active && !invalid && band.high >= xTicks[0] && band.low <= xTicks.at(-1)! && (
            <g className="map-band" fill="var(--accent)">
              <rect x={left} width={right - left} y={T} height={B - T} opacity=".08" />
              <path
                d={`M${left} ${T}V${B}M${right} ${T}V${B}`}
                stroke="var(--accent)"
                opacity=".65"
                strokeDasharray="4 3"
              />
            </g>
          )}
          <DotLayer {...layer} dots={muted} lit={false} />
          {filtered && lit.length <= 50 && (
            <g pointerEvents="none" fill="none" strokeWidth="1.5" opacity=".55">
              {lit.map(({ p, cx, cy }) => (
                <circle
                  key={p.index}
                  cx={cx}
                  cy={cy}
                  r={small ? 7 : 9}
                  stroke={color(displayFamily(p, active))}
                />
              ))}
            </g>
          )}
          <DotLayer {...layer} dots={lit} lit />
          {labels.length > 0 && (
            <g pointerEvents="none">
              {labels.map((m) => (
                <line
                  key={m.index}
                  x1={m.cx}
                  y1={m.cy}
                  x2={m.x}
                  y2={m.y}
                  stroke="var(--secondary)"
                  strokeWidth="1.15"
                />
              ))}
            </g>
          )}
          {markers
            .filter((m) => m.index !== refIndex)
            .map((m) => (
              <g
                key={m.index}
                className="map-alternative"
                pointerEvents="none"
                transform={`translate(${m.cx} ${m.cy})`}
              >
                <path
                  d={diamond}
                  transform="scale(.77)"
                  fill={pointInk[m.index]}
                  stroke="var(--ink)"
                  strokeWidth="1.8"
                />
              </g>
            ))}
          {marker && design && (
            <g
              className="map-target"
              pointerEvents="none"
              transform={`translate(${marker.cx} ${marker.cy})`}
              aria-label={'设计点 ' + design.name}
            >
              <path
                d={`M${L - marker.cx} 0H0V${B - marker.cy}`}
                stroke="var(--orange)"
                strokeDasharray="5 4"
                opacity=".85"
                fill="none"
              />
              <path d={diamond} fill="var(--trace-orange)" stroke="var(--paper)" strokeWidth="4" />
              <path d={diamond} fill="none" stroke="var(--orange)" strokeWidth="1.5" />
              <circle r="3" fill="var(--ink)" />
            </g>
          )}
          {labels.map((m) => (
            <g
              key={m.index}
              data-design={designLetter(m.index)}
              className="point-badge"
              transform={`translate(${m.x} ${m.y})`}
              onClick={() => select(m.index)}
            >
              <title>{designLetter(m.index) + ' · ' + points[m.index].name}</title>
              <circle
                r="10"
                fill={pointInk[m.index]}
                stroke={m.index === refIndex ? 'var(--trace-orange)' : 'var(--paper)'}
                strokeWidth={m.index === refIndex ? 2.5 : 1.3}
              />
              <text y="4" fontSize="11.5" fontWeight="700" fill="white" textAnchor="middle">
                {designLetter(m.index)}
              </text>
            </g>
          ))}
          {cross && (
            <g pointerEvents="none">
              <path
                d={`M${L} ${cross.cy}H${cross.cx}V${B}`}
                fill="none"
                stroke="var(--muted)"
                opacity=".8"
                strokeDasharray="4 4"
              />
              <circle cx={cross.cx} cy={cross.cy} r="8" stroke="var(--ink)" strokeWidth="1.5" fill="none" />
            </g>
          )}
        </svg>
        {!lit.length && !markers.length && (
          <div className="scatter-empty">
            {invalid
              ? '请修正筛选范围'
              : list.length
                ? '匹配记录缺少当前指标，可切换纵轴查看'
                : '没有匹配的记录，可放宽筛选条件'}
          </div>
        )}
        {cross && (
          <div
            className="scatter-tip"
            style={{
              left: clamp(cross.cx - 130, 0, Math.max(W - 260, 0)),
              ...(cross.cy < H / 2 ? { top: cross.cy + 12 } : { bottom: H - cross.cy + 12 }),
            }}
          >
            <strong>
              {cross.p.year} {cross.p.venue} · {cross.p.arch}
            </strong>
            <span>{cross.p.title}</span>
            <b>
              采样 {rate(cross.p.fs!)}　·　带宽 {hz(cross.p.bw!)}
            </b>
            <b>
              {axisLabels[axis]}　{concise(value(cross.p))}
            </b>
          </div>
        )}
      </div>
      {design && (
        <div className="bench-note">
          <span>
            {invalid
              ? '请修正筛选范围。'
              : !lit.length && list.length
                ? '匹配记录缺少当前指标。'
                : !list.length
                  ? '没有匹配记录，试试放宽条件。'
                  : ''}
            {bench.group ? '基准 ' + designLetter(refIndex) + ' · ' : ''}相近工况 {peers.length} 条 ·
            采样率和带宽均在设计值的 1/{bench.factor} 至 {bench.factor} 倍内。
            {status.includes('图外') && '切至「总览」可看图外设计。'}
          </span>
          <span>
            {axis === 'sndr' ? '设计 SNDR 的输入频率可能与文献 HF 不同。' : '请核对文献测量条件和功耗范围。'}
          </span>
        </div>
      )}
    </section>
  )
}

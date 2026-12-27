import { useCompared } from './records'
import { useMemo, useState } from 'react'
import {
  Activity,
  ChartColumn,
  Download,
  SlidersHorizontal,
  Layers,
  Table2,
  Fullscreen,
  PanelRight,
  ArrowRight,
} from 'lucide-react'
import { type Analysis, type Source, short, metric, num, clamp } from './dsp'
import {
  type Curve,
  type DensityOptions,
  exampleCounts,
  measureCodes,
  density,
  defaultDensity,
  densityRows,
  minHits,
} from './density'
import { densityPlot } from './densityPlot'
import { screenPalette, vectorPDF, vectorSVG } from './figure'
import { raster } from './paper'
import { workbook } from './workbook'
import {
  baseName,
  save,
  saveCSV,
  Select,
  Field,
  Panel,
  Stats,
  NumberBox,
  Seg,
  Toggle,
  useSize,
  type Notify,
} from './ui'

type Props = {
  a: Analysis
  linear: boolean
  sources: Source[]
  notify: Notify
  opts: DensityOptions
  change: (p: DensityOptions) => void
  range?: [number, number]
  clear: () => void
}
export function StaticPage({ a, linear, sources, notify, opts, change, range, clear }: Props) {
  const src = a.source
  const [demo, choose] = useState(src.demo && !range ? 1 : 0),
    [view, select] = useState<Curve>(linear ? 'dnl' : 'count')
  const [fold, collapse] = useState(false),
    [ideal, showIdeal] = useState(true)
  const [cursor, point] = useState(-1)
  const [frame, size] = useSize<HTMLDivElement>()
  const [all, setAll] = useState(false)
  const patch = (p: Partial<DensityOptions>) => {
    change({ ...opts, ...p })
    point(-1)
  }
  const o = useMemo(
    () => (demo ? { ...opts, known: true, peak: opts.span * 0.52, center: 0 } : opts),
    [demo, opts],
  )
  const dc = o.mode === 'dc',
    hist = dc || !linear,
    bins = view === 'percent' ? 'percent' : 'count'
  const current: Curve = hist ? bins : view === 'count' || view === 'percent' ? 'dnl' : view
  const bits = o.bits,
    n = 2 ** bits
  const [start, end] = !demo && !all && range ? range : [0, src.samples.length]
  const options = useMemo(
    () =>
      sources.filter(
        (s) =>
          !s.demo && s !== src && (!s.bits || s.bits === bits) && (all || !range || s.samples.length >= end),
      ),
    [sources, src, bits, all, range, end],
  )
  const [extra, compare] = useCompared(options)
  const list = useMemo(
    () => [
      demo
        ? density(exampleCounts(o), o)
        : measureCodes(src.samples.subarray(start, end), o, src.bits === o.bits),
      ...(!demo
        ? extra.map((s) => measureCodes(s.samples.subarray(start, all || !range ? s.samples.length : end), o))
        : []),
    ],
    [src, o, demo, extra, start, end, range, all],
  )
  const r = list[0]
  const label = demo ? '合成示例 · ' + o.mode.toUpperCase() : src.alias || src.name
  const [pin, lock] = useState(false)
  const graph = useMemo(
    () => densityPlot(list, current, dc, ideal, size.width < 510),
    [list, current, dc, ideal, size.width < 510],
  )
  const svg = useMemo(() => vectorSVG(graph.drawing, true), [graph])
  const k = clamp(
    cursor < 0
      ? dc
        ? Math.round(r.mean)
        : (r.suspect[0] ?? r.wide[0] ?? Math.round((r.lo + r.hi) / 2))
      : cursor,
    graph.x0,
    graph.x1,
  )
  const seek = (i: number) => {
    point(i)
    lock(true)
  }
  const locate = (clientX: number) => {
    const b = frame.current!.getBoundingClientRect()
    const x = ((clientX - b.left) / b.width) * graph.drawing.W
    return clamp(
      Math.floor(((x - graph.L) / (graph.R - graph.L)) * (graph.x1 - graph.x0 + 1)) + graph.x0,
      graph.x0,
      graph.x1,
    )
  }
  const field = (
    label: string,
    key: 'bits' | 'span' | 'peak' | 'center' | 'dnlLimit' | 'inlLimit' | 'offsetLimit' | 'gainLimit',
    unit = 'LSB',
    min = 0.000001,
    max = 1e6,
  ) => (
    <Field label={label}>
      <NumberBox
        label={label}
        unit={unit}
        step={key === 'bits' ? 1 : 'any'}
        value={o[key]}
        min={min}
        max={max}
        change={(v) => {
          if (key === 'bits') compare([])
          patch({ [key]: v })
        }}
      />
    </Field>
  )
  const file = demo ? 'ADC_demo' : baseName(src.name)
  const download = async (kind: string) => {
    try {
      const name = file + '_' + current + '.' + kind
      if (kind === 'csv' || kind === 'xlsx') {
        const rows = densityRows(r, o, label)
        if (kind === 'csv') saveCSV(name, rows)
        else save(name, workbook(rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      } else {
        const drawing = densityPlot(list, current, dc, ideal).drawing
        const code = vectorSVG(drawing)
        if (kind === 'svg') save(name, code, 'image/svg+xml')
        if (kind === 'pdf') save(name, vectorPDF(drawing), 'application/pdf')
        if (kind === 'png')
          save(name, await raster(code, (drawing.W * 25.4) / 72, (drawing.H * 25.4) / 72, 600))
      }
      notify('已导出 ' + kind.toUpperCase())
    } catch {
      notify('导出失败，请减少位宽或改用 CSV。')
    }
  }
  const noise = (s: number) => short(s * (o.unit === 'LSB' ? 1 : r.lsb * (o.unit === 'mV' ? 1e3 : 1e6)), 4)
  const msg = dc
    ? r.first === r.last
      ? '只命中一个码，分辨不出码内噪声。'
      : !r.first || r.last === n - 1
        ? '命中边界码，分布可能被截断。'
        : 'σ 使用全部命中码的总体标准差，等效电压按输入满量程换算。'
    : !Number.isFinite(r.dPeak)
      ? '覆盖的内部码不足，无法估计线性度。检查位宽或切换至直流模式。'
      : !r.full
        ? '只覆盖 ' + r.first + '–' + r.last + ' 码。仅估计局部线性度，全量程指标需复核。'
        : !r.qualified
          ? '最少期望命中 ' +
            short(r.minExpected, 1) +
            ' 次，低于 ' +
            minHits +
            ' 次的初筛值。请增加样本并检查激励。'
          : '已覆盖两端，内部码最少期望命中 ' + short(r.minExpected, 1) + ' 次。'
  const rows: [string, number, number][] = [
    ['DNL Max', r.dMax, o.dnlLimit],
    ['DNL Min', r.dMin, o.dnlLimit],
    ['INL Max', r.iMax, o.inlLimit],
    ['INL Min', r.iMin, o.inlLimit],
    ['偏移误差', r.offset, o.offsetLimit],
    ['增益误差', r.gain, o.gainLimit],
  ]
  const top = (
    <div className="lab-actions">
      <button className="button sm" onClick={() => collapse(!fold)}>
        <PanelRight />
        {fold ? '显示设置' : '收起设置'}
      </button>
      <a className="button sm" href={linear ? '#hist' : '#linearity'}>
        {linear ? '码字直方图' : '线性度分析'}
        <ArrowRight />
      </a>
    </div>
  )
  return (
    <div className="stack density">
      <div className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <Activity />
          </span>
          <div>
            <strong>{label}</strong>
            <small>
              {num(r.total)} 个样本 · {bits} bit · 1 LSB = {short(1e6 * r.lsb, 3)} µV
              {!demo && range && !all ? ' · 区间 [' + start + ', ' + end + ')' : ''}
            </small>
          </div>
        </div>
        {top}
      </div>
      <div className={fold ? 'stack' : 'tool-layout'}>
        <div className="tool-main">
          <Stats
            items={
              dc
                ? [
                    ['平均码', short(r.mean, 3)],
                    ['标准差 σ', short(r.sigma, 4), 'LSB'],
                    ['等效噪声 RMS', noise(r.sigma), o.unit],
                    ['峰峰值', noise(r.last - r.first), o.unit],
                  ]
                : [
                    [r.full ? 'DNL 峰值' : '局部 DNL', metric(r.dPeak, 3), 'LSB'],
                    [r.full ? 'INL 峰值' : '局部 INL', metric(r.iPeak, 3), 'LSB'],
                    [
                      '疑似失码',
                      Number.isFinite(r.dPeak) && (r.qualified || r.suspect.length)
                        ? String(r.suspect.length)
                        : '—',
                      '个',
                    ],
                    ['内部未命中', Number.isFinite(r.dPeak) ? String(r.empty.length) : '—', '个'],
                  ]
            }
          />
          <Panel
            title={hist ? '码密度分布' : '静态传输特性'}
            icon={<ChartColumn />}
            action={
              <button
                className="plain"
                onClick={() =>
                  frame.current?.parentElement
                    ?.requestFullscreen?.()
                    .catch(() => notify('请使用浏览器全屏。'))
                }
              >
                <Fullscreen />
                全屏
              </button>
            }
            cls="density-chart"
          >
            <div className="inline-actions">
              {hist ? (
                <Seg
                  items={[
                    ['count', '计数'],
                    ['percent', '占比'],
                  ]}
                  active={bins}
                  set={select}
                />
              ) : (
                <Seg<Curve>
                  items={[
                    ['dnl', 'DNL'],
                    ['inl', 'INL'],
                    ['transition', '转换电平'],
                  ]}
                  active={current}
                  set={select}
                />
              )}
              {(hist || current === 'transition') && (
                <Toggle name={dc ? '高斯拟合' : '理想参考'} checked={ideal} change={showIdeal} />
              )}
            </div>
            <div
              className="code-graph"
              ref={frame}
              tabIndex={0}
              aria-label="逐码读数"
              onKeyDown={(e) => {
                if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                  e.preventDefault()
                  seek(clamp(k + (e.key === 'ArrowLeft' ? -1 : 1), graph.x0, graph.x1))
                }
              }}
              onPointerMove={(e) => {
                if (!pin) point(locate(e.clientX))
              }}
              onClick={(e) => {
                point(locate(e.clientX))
                lock(!pin)
              }}
            >
              <div dangerouslySetInnerHTML={{ __html: svg }} />
              <i style={{ left: (100 * graph.x(k)) / graph.drawing.W + '%' }} />
            </div>
            <div className="code-read">
              <button onClick={() => lock(!pin)}>
                {pin ? '已锁定' : '码字'} {k}
              </button>
              <span>{num(r.count[k])} 次</span>
              <span>期望 {short(r.expected[k], 2)}</span>
              <span>{short(r.percent[k], 3)}%</span>
              {!dc && (
                <>
                  <span>DNL {metric(r.dnl[k], 3)}</span>
                  <span>INL {metric(r.inl[k], 3)}</span>
                  <span>转换点 {metric(r.transition[k], 3)} LSB</span>
                </>
              )}
            </div>
            {list.length > 1 && (
              <div className="lab-actions">
                {list.map((v, i) => (
                  <span key={i} className="pvt-legend">
                    <i style={{ background: screenPalette[i] }} />#{i + 1}{' '}
                    {i ? extra[i - 1].alias || extra[i - 1].name : label} · {short(v[current][k], 3)}
                  </span>
                ))}
              </div>
            )}
            <p className="lab-note">
              {msg} {hist && !dc ? '首尾命中码不参与码宽估计。' : ''}
            </p>
          </Panel>
          {!dc && (
            <Panel
              title="静态指标"
              icon={<Table2 />}
              action={
                <span className="check-pill" data-grade={r.status}>
                  {r.status}
                  {!o.known ? ' · 仅线性度' : ''}
                </span>
              }
            >
              <div className="scroll-table numeric">
                <table>
                  <thead>
                    <tr>
                      <th>指标</th>
                      <th>测量值 · LSB</th>
                      <th>绝对值上限</th>
                      <th>判定</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(([name, v, t]) => (
                      <tr key={name}>
                        <td>{name}</td>
                        <td>{metric(v, 4)}</td>
                        <td>&lt; {t}</td>
                        <td>
                          <span className="check-pill" data-grade={r.grade(v, t)}>
                            {r.grade(v, t)}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="lab-note">
                {o.known
                  ? '转换点相对满量程下限。偏移用首个转换点，增益误差用首末转换跨度。'
                  : '未知激励幅度时，转换电平按拟合线归一。填写实测激励参数后可估算偏移和增益误差。'}
              </p>
              {(
                [
                  ['疑似失码', r.suspect],
                  ['异常码宽', r.wide],
                  ['未命中', r.empty],
                ] as const
              ).map(([t, arr]) =>
                arr.length ? (
                  <div className="lab-actions" key={t}>
                    {t} · {num(arr.length)}
                    {arr.slice(0, 10).map((i) => (
                      <button className="button sm" key={i} onClick={() => seek(i)}>
                        #{i}
                      </button>
                    ))}
                  </div>
                ) : null,
              )}
            </Panel>
          )}
          <Panel
            title="逐码数据"
            icon={<Table2 />}
            action={
              <NumberBox label="定位码字" min={graph.x0} max={graph.x1} step={1} value={k} change={seek} />
            }
          >
            <div className="scroll-table readings code-list">
              <table>
                <thead>
                  <tr>
                    {['码字', '次数', '期望', '占比', ...(dc ? [] : ['DNL', 'INL', '转换电平'])].map((h) => (
                      <th key={h}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {Array.from(
                    { length: Math.min(9, n) },
                    (_, j) => clamp(k - 4, 0, Math.max(0, n - 9)) + j,
                  ).map((i) => (
                    <tr key={i} className={k === i ? 'read-active' : ''} onClick={() => seek(i)}>
                      <td>{i}</td>
                      <td data-label="次数">{num(r.count[i])}</td>
                      <td data-label="期望">{short(r.expected[i], 2)}</td>
                      <td data-label="占比">{short(r.percent[i], 4)}%</td>
                      {!dc &&
                        [r.dnl, r.inl, r.transition].map((v, j) => (
                          <td data-label={['DNL', 'INL', '转换电平'][j]} key={j}>
                            {metric(v[i], 4)}
                          </td>
                        ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </div>
        {!fold && (
          <div className="tool-controls">
            <Panel
              title="测量设置"
              icon={<SlidersHorizontal />}
              reset={() => {
                change({ ...defaultDensity, bits: clamp(src.bits ?? 10, 2, 16) })
                compare([])
                point(-1)
              }}
            >
              <Field label="分析输入">
                <Select
                  label="分析输入"
                  items={[
                    [0, '当前文件'],
                    [1, '合成示例'],
                  ]}
                  value={demo}
                  change={(v) => {
                    choose(v)
                    compare([])
                    point(-1)
                  }}
                />
              </Field>
              <Field label="激励类型">
                <Select<DensityOptions['mode']>
                  label="激励类型"
                  items={[
                    ['ramp', 'Ramp · 均匀慢斜坡'],
                    ['sine', 'Sine · 正弦码密度'],
                    ['dc', 'DC · 直流噪声'],
                  ]}
                  value={o.mode}
                  change={(mode) => patch({ mode })}
                />
              </Field>
              {!demo && range && (
                <div className="lab-actions">
                  <button
                    className="plain"
                    onClick={() => {
                      setAll(!all)
                      compare([])
                    }}
                  >
                    {all ? '使用游标区间' : '使用全部样本'}
                  </button>
                  <button className="plain" onClick={clear}>
                    清除选区
                  </button>
                </div>
              )}
              {!dc && (
                <Field label="拟合方式">
                  <Select<DensityOptions['fit']>
                    label="拟合方式"
                    items={[
                      ['end', '端点拟合'],
                      ['best', '最小二乘拟合'],
                    ]}
                    value={o.fit}
                    change={(fit) => patch({ fit })}
                  />
                </Field>
              )}
              {field('分辨率', 'bits', 'bit', 2, 16)}
              {field('输入满量程', 'span', 'Vpp')}
              {dc ? (
                <Field label="噪声单位">
                  <Select<DensityOptions['unit']>
                    label="噪声单位"
                    items={['LSB', 'mV', 'µV']}
                    value={o.unit}
                    change={(unit) => patch({ unit })}
                  />
                </Field>
              ) : (
                !demo && (
                  <>
                    <Toggle
                      name="已知激励幅度与中点"
                      checked={o.known}
                      change={(known) => patch({ known })}
                    />
                    {o.known && (
                      <>
                        {field('激励峰值', 'peak', 'V')}
                        {field('相对中点', 'center', 'V', -1e6)}
                      </>
                    )}
                  </>
                )
              )}
              <div className="hint">
                {demo
                  ? '合成数据供算法演示。'
                  : !src.bits
                    ? '已将归一化幅值量化为码字。测量真实线性度请导入 ADC 输出码。'
                    : src.bits !== bits
                      ? '位宽与导入编码不一致，请复核。'
                      : ''}
                {dc
                  ? '请使用稳定直流输入。'
                  : o.mode === 'ramp'
                    ? '请使用匀速慢斜坡，保持均匀取样。'
                    : '请保证正弦相位分布均匀，避免相位点过少。'}
              </div>
            </Panel>
            <Panel cls="code-exports" title="导出结果" icon={<Download />}>
              <div className="lab-actions">
                {['xlsx', 'csv', 'svg', 'pdf', 'png'].map((ext) => (
                  <button className="button sm" key={ext} onClick={() => download(ext)}>
                    {ext === 'xlsx' ? 'Excel' : ext.toUpperCase()}
                  </button>
                ))}
              </div>
              <p className="lab-note">表格包含主数据逐码结果。图稿保留叠加曲线，PNG 为 600 dpi。</p>
            </Panel>
            {!dc && (
              <Panel title="绝对值上限" icon={<SlidersHorizontal />}>
                {field('DNL 上限', 'dnlLimit')}
                {field('INL 上限', 'inlLimit')}
                {field('偏移上限', 'offsetLimit')}
                {field('增益上限', 'gainLimit')}
              </Panel>
            )}
            <Panel title="工况对比" icon={<Layers />}>
              <p className="lab-note">依次导入同激励的不同工况，从会话中勾选最多 5 组对照数据。</p>
              {!demo &&
                options.map((s, i) => (
                  <label key={i} className="code-option">
                    <input
                      type="checkbox"
                      checked={extra.includes(s)}
                      disabled={extra.length >= 5 && !extra.includes(s)}
                      onChange={() =>
                        compare(extra.includes(s) ? extra.filter((v) => v !== s) : [...extra, s])
                      }
                    />
                    {s.alias || s.name}
                  </label>
                ))}
            </Panel>
          </div>
        )}
      </div>
    </div>
  )
}

import { useRef, useState, useEffect, useMemo } from 'react'
import {
  FileUp,
  FileSpreadsheet,
  Play,
  Layers,
  ArrowRight,
  SlidersHorizontal,
  ChartNoAxesCombined,
  ChartScatter,
  Download,
  FlaskConical,
} from 'lucide-react'
import { defaults, metric, hz, short, num, winTypes, windowNames, type Analysis, type Source } from './dsp'
import {
  grade,
  statistics,
  batchTable,
  pvtExamples,
  type Limits,
  type BatchRow,
  type Kpi,
  type Plan,
  type BatchOptions,
} from './measure'
import { type Trace, compose, vectorSVG, screenPalette, initialStyle } from './figure'
import { startJob, useJob } from './jobs'
import { workbook } from './workbook'
import { Field, Panel, NumberBox, Select, useToolState, saveCSV, save } from './ui'
import { pvtPoint, type DesignPoint } from './benchmark'
import { PVTBenchmark } from './pvtBenchmark'
type Batch = { files: File[]; example: boolean; rows: BatchRow[]; plan?: Plan }
const metrics: Kpi[] = ['sndr', 'sfdr', 'enob']
const units = { sndr: 'dB', sfdr: 'dBc', enob: 'bit' }
const defaultsPVT = { sndr: 65, sfdr: 75, enob: 10.5 }
function comparisonName(r: BatchRow) {
  return (r.process || 'Run') + '-' + (r.index + 1)
}
function Overlay({
  batch,
  selected,
  publish,
}: {
  batch: Batch
  selected: number[]
  publish: (t: Trace[]) => void
}) {
  const [lines, set] = useState<Trace[]>([]),
    [err, warn] = useState('')
  const refs = useRef(new Map<number, Trace>())
  const { files, plan } = batch
  useEffect(() => {
    const cache = refs.current
    let stop = () => {}
    warn('')
    set([])
    for (const i of cache.keys()) if (!selected.includes(i)) cache.delete(i)
    if (!plan) return
    const pending = selected.filter((i) => !cache.has(i))
    function next() {
      const i = pending.shift()
      if (i === undefined) {
        set(selected.map((n) => cache.get(n)!))
        return
      }
      stop = startJob(
        { type: 'read', file: files[i], plan: plan!, label: comparisonName(batch.rows[i]) },
        (m) => {
          if (m.type === 'trace') {
            cache.set(i, m.trace)
            next()
          }
        },
        warn,
      )
    }
    next()
    return () => stop()
  }, [selected, files, plan])
  const figure = useMemo(() => {
    if (!lines.length) return ''
    return vectorSVG(
      compose(
        lines,
        {
          ...initialStyle(lines[0]),
          width: 161,
          height: 71,
          font: 9,
          line: 0.45,
          marks: false,
        },
        true,
      ),
      true,
    )
  }, [lines])
  return (
    <Panel
      title="工况频谱叠加"
      icon={<Layers />}
      cls="pvt-overlay"
      action={
        <button
          className="button sm"
          disabled={!lines.length || lines.length !== selected.length}
          onClick={() => publish(lines)}
        >
          送入论文绘图
          <ArrowRight />
        </button>
      }
    >
      {err ? (
        <div role="alert" className="error-text">
          {err}
        </div>
      ) : !selected.length ? (
        <p className="lab-note">在表格中勾选最多 6 个工况进行比较。</p>
      ) : !figure ? (
        <progress />
      ) : (
        <>
          <div className="pvt-figure" dangerouslySetInnerHTML={{ __html: figure }} />
          <div className="lab-actions">
            {lines.map((line, i) => (
              <span className="pvt-legend" key={i} title={line.name}>
                <i style={{ background: screenPalette[i] }} />
                {line.label} · {metric(line.sndr)} dB
              </span>
            ))}
          </div>
        </>
      )}
    </Panel>
  )
}
function Distribution({ batch, kpi, limits }: { batch: Batch; kpi: Kpi; limits: Limits }) {
  const values = batch.rows.flatMap((r) =>
    r.result && Number.isFinite(r.result[kpi]) ? [r.result[kpi]] : [],
  )
  if (!values.length) return null
  const lo = Math.min(...values),
    hi = Math.max(...values),
    n = hi === lo ? 1 : Math.min(24, Math.ceil(Math.sqrt(values.length)) + 1)
  const bins = Array.from({ length: n }, () => 0)
  for (const v of values) bins[Math.min(n - 1, Math.floor(((v - lo) / (hi - lo || 1)) * n))]++
  const max = Math.max(...bins)
  return (
    <Panel title={kpi.toUpperCase() + ' 分布'} icon={<ChartNoAxesCombined />} cls="hist-panel">
      <div className="pvt-hist">
        {bins.map((v, i) => {
          const min = lo + (i * (hi - lo)) / n,
            high = lo + ((i + 1) * (hi - lo)) / n
          return (
            <div key={i} title={metric(min, 3) + ' – ' + metric(high, 3) + ' · ' + v + ' 个工况'}>
              <div
                style={{
                  height: (100 * v) / max + '%',
                  background:
                    high < limits[kpi]
                      ? 'var(--trace-orange)'
                      : min < limits[kpi]
                        ? 'var(--quiet)'
                        : 'var(--trace-blue)',
                }}
              >
                <span>{v}</span>
              </div>
            </div>
          )
        })}
      </div>
      <div className="lab-between">
        <span>{metric(lo)}</span>
        <span>{units[kpi]}</span>
        <span>{metric(hi)}</span>
      </div>
      <p className="lab-note">
        等宽分组 · {values.length} 个有效值。橙色低于下限，灰蓝色跨越下限。可用于检查 Monte Carlo 样本分布。
      </p>
    </Panel>
  )
}
type Props = {
  a: Analysis
  add: (s: Source) => void
  publish: (t: Trace[]) => void
  open: () => void
  pending?: File[]
  consumed: () => void
}
export function PVTPage({ a, add, publish, open, pending, consumed }: Props) {
  const [batch, update] = useToolState<Batch>('pvt-data', () => ({
    files: pvtExamples(),
    example: true,
    rows: [],
  }))
  const [limits, limit] = useToolState<Limits>('pvt-limits', defaultsPVT)
  const [selected, choose] = useToolState<number[]>('pvt-traces', [])
  const [points, stagePoints] = useState<DesignPoint[] | null>(null)
  const [kpi, pick] = useState<Kpi>('sndr'),
    [filter, show] = useState('all'),
    [order, sort] = useState('file')
  const [mode, switchMode] = useToolState<'auto' | 'template'>('pvt-mode', 'auto')
  const [p, params] = useToolState('pvt-params', defaults),
    [automatic, auto] = useToolState('pvt-auto', true)
  const original = useRef(a)
  const ref = useRef<HTMLInputElement>(null)
  const { run, busy, error, cancel, warn } = useJob(),
    single = useJob()
  const { files, rows, plan, example } = batch
  const stat = statistics(rows, kpi),
    pass = rows.filter((r) => grade(r, limits) === '达标').length,
    errors = rows.filter((r) => !r.result).length
  const view = rows.filter(
    (r) =>
      filter === 'all' ||
      (filter === 'out'
        ? grade(r, limits) !== '达标'
        : filter === 'errors'
          ? !r.result
          : grade(r, limits) === '达标'),
  )
  if (order === 'low') {
    const rank = (r: BatchRow) => (r.result && Number.isFinite(r.result[kpi]) ? r.result[kpi] : Infinity)
    view.sort((a, b) => rank(a) - rank(b))
  }
  if (order === 'name') view.sort((a, b) => a.name.localeCompare(b.name))
  const begin = (list: File[], demo: boolean, options: BatchOptions) => {
    if (!list.length) return
    single.cancel()
    single.warn('')
    choose([])
    show('all')
    update({ files: list, example: demo, rows: [] })
    const initial: number[] = []
    run({ type: 'batch', files: list, options }, (m) => {
      if (m.type === 'row') {
        if (m.row.result && initial.length < 3) initial.push(m.row.index)
        update((old) => ({ ...old, rows: [...old.rows, m.row], plan: m.plan }))
      }
      if (m.type === 'done') choose(initial)
    })
  }
  const demo = () => {
    switchMode('auto')
    params(defaults)
    auto(true)
    begin(pvtExamples(), true, { params: defaults, automatic: true })
  }
  useEffect(() => {
    if (!pending && example && !rows.length) demo()
  }, [])
  useEffect(() => {
    if (a !== original.current && a.source.capture) {
      cancel()
      switchMode('template')
    }
    original.current = a
  }, [a])
  const stage = (list: File[]) => {
    if (!list.length) return
    cancel()
    single.cancel()
    warn('')
    single.warn('')
    choose([])
    show('all')
    update({ files: list, example: false, rows: [] })
  }
  useEffect(() => {
    if (pending) {
      stage(pending)
      consumed()
    }
  }, [pending])
  const start = () =>
    begin(files, example, {
      params: p,
      automatic,
      template:
        mode === 'template' && a.source.capture ? { params: a.p, capture: a.source.capture } : undefined,
    })
  const openRow = (i: number) =>
    single.run({ type: 'read', file: files[i], plan: plan! }, (m) => {
      if (m.type === 'loaded') add({ ...m.source, localFile: files[i], example })
    })
  const toggle = (i: number) => choose((old) => (old.includes(i) ? old.filter((n) => n !== i) : [...old, i]))
  const download = (excel: boolean) => {
    const table = batchTable(rows, limits, plan)
    if (excel)
      save(
        'ADC-PVT.xlsx',
        workbook(table),
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      )
    else saveCSV('ADC-PVT.csv', table)
  }
  const advance = (v: Partial<typeof p>) => params((old) => ({ ...old, ...v }))
  return (
    <div className="lab">
      <section className="card lab-bar batch-load">
        <div className="lab-source">
          <span className="lab-icon">
            <FileSpreadsheet />
          </span>
          <div>
            <strong>
              {example ? '合成示例 · ' : ''}
              {files.length} 个文件 ·{' '}
              {busy
                ? '处理中 ' + rows.length + '/' + files.length
                : rows.length === 0
                  ? '待分析'
                  : rows.length === files.length
                    ? '分析完成'
                    : '已停止 ' + rows.length + '/' + files.length}
            </strong>
            <small title={files.map((f) => f.name).join('\n')}>
              {files[0]?.name}
              {files.length > 1 ? ' 等 · 可拖入多份 CSV / VCSV / MAT' : ''}
            </small>
          </div>
        </div>
        <div className="lab-actions">
          <input
            ref={ref}
            type="file"
            aria-label="选择工况文件"
            multiple
            hidden
            accept=".csv,.vcsv,.tsv,.txt,.dat,.out,.mat,.prn"
            onChange={(e) => {
              stage(Array.from(e.target.files || []))
              e.target.value = ''
            }}
          />
          <button className="plain" onClick={demo}>
            <FlaskConical />
            加载示例
          </button>
          <button className="button sm" onClick={() => ref.current?.click()}>
            <FileUp />
            选择多个文件
          </button>
          {busy ? (
            <button className="button sm" onClick={cancel}>
              停止分析
            </button>
          ) : (
            <button
              className="button primary sm"
              disabled={!files.length || (mode === 'template' && !a.source.capture)}
              onClick={start}
            >
              <Play />
              开始批量分析
            </button>
          )}
        </div>
      </section>
      {busy && <progress max={files.length} value={rows.length} />}
      {(error || single.error) && (
        <div role="alert" className="error-text">
          {error || single.error}
        </div>
      )}
      <Panel
        title="统一取样与 FFT"
        icon={<SlidersHorizontal />}
        cls="batch-config"
        action={
          <button className="plain" onClick={open}>
            导入基准波形
            <ArrowRight />
          </button>
        }
      >
        <div className="lab-fields">
          <Field label="取样模板">
            <Select
              label="取样模板"
              items={[
                ['auto', '首个有效文件'],
                ['template', '当前频谱设置'],
              ]}
              value={mode}
              change={switchMode}
            />
          </Field>
          {mode === 'auto' ? (
            <>
              <Field label="FFT 点数">
                <Select
                  label="批量 FFT 点数"
                  value={automatic ? 0 : p.n}
                  change={(v) => {
                    auto(!v)
                    if (v) advance({ n: v })
                  }}
                  items={[[0, '自动统一'], ...Array.from({ length: 15 }, (_, i) => 2 ** (i + 6))]}
                />
              </Field>
              <Field label="窗函数">
                <Select
                  label="批量窗函数"
                  value={p.win}
                  items={winTypes.map((w) => [w, windowNames[w]] as const)}
                  change={(win) => advance({ win })}
                />
              </Field>
              <Field label="过采样率">
                <Select
                  label="批量 OSR"
                  items={[1, 2, 4, 8, 16, 32, 64, 128, 256, 512]}
                  value={p.osr}
                  change={(osr) => advance({ osr, search: osr > 1 ? 'band' : 'all' })}
                />
              </Field>
              <Field label="无时间轴采样率">
                <NumberBox
                  label="无时间轴采样率"
                  value={p.fs / 1e6}
                  unit="MHz"
                  min={1e-9}
                  max={1e8}
                  change={(x) => advance({ fs: x * 1e6 })}
                />
              </Field>
            </>
          ) : (
            <div className="template-detail">
              {a.source.capture
                ? (a.source.alias || a.source.name) +
                  ' · ' +
                  a.source.capture.signal +
                  ' · ' +
                  a.source.capture.method +
                  ' · ' +
                  hz(a.p.fs) +
                  ' · ' +
                  a.p.n +
                  ' × ' +
                  a.frames +
                  ' · ' +
                  a.p.win +
                  ' · OSR ' +
                  short(a.p.osr)
                : '请先导入一份基准波形，配置取样与频谱。'}
            </div>
          )}
        </div>
        <p className="lab-note">
          运行时固定信号名、位序、取样和 FFT 设置。缺列、样本不足或采样率差异超过 1 ppm
          的文件单独报错。自定义点数、延时和分段平均可复用当前频谱。
        </p>
        <div className="lab-fields limits">
          {metrics.map((k) => (
            <Field key={k} label={k.toUpperCase() + ' 下限'}>
              <NumberBox
                label={k.toUpperCase() + ' 下限'}
                value={limits[k]}
                unit={units[k]}
                change={(v) => limit((old) => ({ ...old, [k]: v }))}
              />
            </Field>
          ))}
          <button className="plain" onClick={() => limit(defaultsPVT)}>
            恢复示例门限
          </button>
        </div>
      </Panel>
      {rows.length > 0 && (
        <>
          <div className="lab-summary">
            <div>
              <small>达标 / 已处理</small>
              <strong>
                {pass} / {rows.length}
              </strong>
              <small>
                失败 {errors} · 需复核 {rows.filter((r) => grade(r, limits) === '需复核').length}
              </small>
            </div>
            <div>
              <small>
                最低 {kpi.toUpperCase()} · {units[kpi]}
              </small>
              <strong>{metric(stat.min)}</strong>
              <small title={stat.worst?.name}>{stat.worst?.name || '无有效值'}</small>
            </div>
            <div>
              <small>
                平均 {kpi.toUpperCase()} · {units[kpi]}
              </small>
              <strong>{metric(stat.average)}</strong>
              <small>有效 {stat.count} 组</small>
            </div>
            <div>
              <small>样本标准差 · {units[kpi]}</small>
              <strong>{metric(stat.sigma, 3)}</strong>
              <small>分母 n − 1</small>
            </div>
          </div>
          <Panel
            title="工况结果"
            cls="lab-table batch-table"
            action={
              <div className="lab-actions">
                <button className="plain" onClick={() => download(false)}>
                  <Download />
                  CSV
                </button>
                <button className="button sm" onClick={() => download(true)}>
                  <FileSpreadsheet />
                  导出 Excel
                </button>
              </div>
            }
          >
            <div className="lab-filter">
              <Select
                label="统计指标"
                items={metrics.map((k) => [k, k.toUpperCase()] as const)}
                value={kpi}
                change={pick}
              />
              <Select
                label="结果筛选"
                items={[
                  ['all', '全部工况'],
                  ['out', '异常与未达标'],
                  ['pass', '仅达标'],
                  ['errors', '读取失败'],
                ]}
                value={filter}
                change={show}
              />
              <Select
                label="结果排序"
                items={[
                  ['file', '文件顺序'],
                  ['low', '指标从低到高'],
                  ['name', '文件名排序'],
                ]}
                value={order}
                change={sort}
              />
              <button className="plain" onClick={() => choose([])}>
                清空叠加 ({selected.length}/6)
              </button>
              <button
                className="button sm primary pvt-to-map"
                aria-haspopup="dialog"
                disabled={
                  busy ||
                  !plan ||
                  !selected.length ||
                  selected.some(
                    (i) => !rows[i]?.result || !Number.isFinite(rows[i].result?.sndr) || !!rows[i].error,
                  )
                }
                onClick={() => {
                  if (plan) stagePoints(selected.map((i) => pvtPoint(rows[i], plan, example)))
                }}
              >
                <ChartScatter />
                送入性能地图
              </button>
            </div>
            {plan && (
              <p className="lab-note">
                已运行 · {plan.capture.signal} · {hz(plan.params.fs, 7)} · {num(plan.params.n)} ×{' '}
                {plan.params.frames ?? 1} · {plan.params.win} · OSR {short(plan.params.osr)}。修改取样或 FFT
                后请重新运行。门限实时生效，导出包含全部已处理行。
              </p>
            )}
            <div className="scroll-table">
              <table>
                <thead>
                  <tr>
                    {[
                      '叠加',
                      '文件 / 工况',
                      '工艺',
                      'VDD (V)',
                      '温度 (°C)',
                      'MC',
                      'SNDR',
                      'SFDR',
                      'ENOB',
                      'SNR',
                      'THD',
                      '判定',
                      '诊断 / 失败原因',
                    ].map((l) => (
                      <th key={l}>{l}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {view.map((row) => {
                    const i = row.index,
                      v = row.result,
                      status = grade(row, limits)
                    return (
                      <tr key={i} className={stat.worst === row ? 'worst' : ''}>
                        <td>
                          <input
                            type="checkbox"
                            aria-label={'叠加 ' + row.name}
                            checked={selected.includes(i)}
                            disabled={!v || busy || (!selected.includes(i) && selected.length >= 6)}
                            onChange={() => toggle(i)}
                          />
                        </td>
                        <td>
                          <button
                            className="plain filename"
                            title={row.name}
                            disabled={!v || single.busy}
                            onClick={() => openRow(i)}
                          >
                            {row.name}
                          </button>
                          {row === stat.worst && <span className="worst-mark">最低</span>}
                        </td>
                        <td data-label="工艺">{row.process || '—'}</td>
                        <td data-label="VDD (V)">{row.vdd ?? '—'}</td>
                        <td data-label="温度 (°C)">{row.temp ?? '—'}</td>
                        <td data-label="MC">{row.run ?? '—'}</td>
                        {(['sndr', 'sfdr', 'enob', 'snr', 'thd'] as const).map((k) => (
                          <td
                            key={k}
                            data-label={k.toUpperCase()}
                            className={v && k in limits && v[k] < limits[k as Kpi] ? 'below' : ''}
                          >
                            {metric(v?.[k] ?? NaN)}
                          </td>
                        ))}
                        <td>
                          <span className={'lab-tag ' + (status === '达标' ? 'pass' : 'fail')}>{status}</span>
                        </td>
                        <td className="lab-wrap" data-empty={!(row.error || v?.notes)}>
                          {row.error || v?.notes || '—'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {!view.length && <p className="lab-empty">没有符合筛选条件的工况。</p>}
          </Panel>
          <div className="batch-viz">
            <Overlay batch={batch} selected={selected} publish={publish} />
            <Distribution batch={batch} kpi={kpi} limits={limits} />
          </div>
        </>
      )}
      {points && <PVTBenchmark points={points} close={() => stagePoints(null)} />}
      <p className="lab-note">
        文件名示例
        TT_1.8V_27C_MC03.csv。未识别的工况字段留空。默认门限为示例值，请按设计目标设置。统计包含所有可计算的该项指标。点击文件名可在频谱页复核。
      </p>
    </div>
  )
}

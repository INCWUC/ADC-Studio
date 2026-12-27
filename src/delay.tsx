import { useState, useEffect, useMemo, useRef } from 'react'
import {
  Clock3,
  FileUp,
  Download,
  ScanLine,
  Play,
  ArrowRight,
  CheckCircle2,
  TriangleAlert,
} from 'lucide-react'
import { defaults, type Analysis, type Source, hz, metric, short, num, clamp } from './dsp'
import { parseWaveText } from './cadence'
import { describe, extract, timeLabel } from './capture'
import { delayExample, delayCount, type Input, type DelayResult, type DelayRow } from './measure'
import { useJob } from './jobs'
import { Field, NumberBox, Panel, baseName, saveCSV, useSize } from './ui'

function demoInput(): Input {
  const text = delayExample(),
    name = 'SAR_EOC_settling.csv'
  const file = new File([text], name, { type: 'text/csv' })
  const data = parseWaveText(text, 'auto', name),
    info = describe(data, defaults)
  const src = extract(data, info, info.initial, defaults).source
  return { file, example: true, plan: { capture: src.capture!, params: src.params } }
}
const ns = (v: number) => +(v * 1e9).toPrecision(10)
const label = (r: DelayRow) => r.reason ?? (r.transitions ? '存在跳变' : r.changed ? '码字变化' : '可用')
function DelayChart({
  result,
  index,
  choose,
}: {
  result: DelayResult
  index: number
  choose: (i: number) => void
}) {
  const { rows, window: win } = result
  const [ref, size] = useSize<HTMLDivElement>()
  const w = size.width || 680,
    h = 270,
    l = 46,
    r = w - 18,
    top = 30,
    b = h - 43
  const vals = rows.flatMap((x) => (x.sndr === undefined ? [] : [x.sndr]))
  const lo = Math.floor((Math.min(...vals) - 1) / 5) * 5,
    hi = Math.ceil((Math.max(...vals) + 1) / 5) * 5
  const X = (i: number) => l + ((r - l) * i) / (rows.length - 1),
    Y = (v: number) => b - ((b - top) * (v - lo)) / (hi - lo)
  const ticks = Math.min(rows.length - 1, w < 480 ? 4 : 6)
  return (
    <div ref={ref} className="delay-chart">
      {!vals.length ? (
        <div className="lab-empty">未得到有效频谱。请查看下方各点的失败原因并调整范围。</div>
      ) : (
        <svg
          role="img"
          aria-label="延时与 SNDR 曲线"
          viewBox={'0 0 ' + w + ' ' + h}
          onPointerDown={(e) =>
            choose(
              clamp(
                Math.round(
                  ((e.clientX - e.currentTarget.getBoundingClientRect().left - l) / (r - l)) *
                    (rows.length - 1),
                ),
                0,
                rows.length - 1,
              ),
            )
          }
        >
          <text x={l} y={13}>
            SNDR (dB)
          </text>
          {win && (
            <rect x={X(win.lo)} width={X(win.hi) - X(win.lo)} y={top} height={b - top} fill="var(--mint)" />
          )}
          {Array.from({ length: 6 }, (_, i) => {
            const v = lo + (i * (hi - lo)) / 5
            return (
              <g key={i}>
                <path d={'M' + l + ' ' + Y(v) + 'H' + r} stroke="var(--grid)" strokeDasharray="3 4" />
                <text textAnchor="end" x={l - 9} y={Y(v) + 4}>
                  {short(v, 1)}
                </text>
              </g>
            )
          })}
          {Array.from({ length: ticks + 1 }, (_, i) => {
            const k = Math.round((i * (rows.length - 1)) / ticks)
            return (
              <text key={i} x={X(k)} y={b + 18} textAnchor={i === ticks ? 'end' : 'middle'}>
                {+ns(rows[k].phase).toPrecision(4)}
              </text>
            )
          })}
          <text textAnchor="middle" x={(l + r) / 2} y={h - 3}>
            取样延时 (ns)
          </text>
          <path
            fill="none"
            stroke="var(--trace-blue)"
            strokeWidth="2"
            d={rows
              .map((z, i) =>
                z.sndr === undefined
                  ? ''
                  : (rows[i - 1]?.sndr === undefined ? 'M' : 'L') + X(i) + ' ' + Y(z.sndr),
              )
              .join(' ')}
          />
          {win && (
            <path d={'M' + X(win.pick) + ' ' + top + 'V' + b} stroke="var(--teal)" strokeDasharray="4 3" />
          )}
          {rows.map((z, i) =>
            z.sndr === undefined ? (
              <path
                key={i}
                d={'M' + (X(i) - 3) + ' ' + (b - 3) + 'l6 6m0 -6l-6 6'}
                stroke="var(--orange)"
                strokeWidth="1.6"
              >
                <title>{timeLabel(z.phase) + ' · ' + label(z)}</title>
              </path>
            ) : (
              <circle
                key={i}
                cx={X(i)}
                cy={Y(z.sndr)}
                r={i === index ? 5 : i === win?.pick ? 4 : rows.length > 90 ? 1.7 : 3.5}
                stroke="var(--paper)"
                fill={
                  i === win?.pick
                    ? 'var(--teal)'
                    : z.reason || z.transitions
                      ? 'var(--trace-orange)'
                      : 'var(--trace-blue)'
                }
              >
                <title>{timeLabel(z.phase) + ' · ' + metric(z.sndr ?? NaN) + ' dB · ' + label(z)}</title>
              </circle>
            ),
          )}
          <path d={'M' + X(index) + ' ' + top + 'V' + b} stroke="var(--blue-text)" strokeDasharray="2 4" />
        </svg>
      )}
    </div>
  )
}
type Props = { a: Analysis; add: (s: Source) => void; open: (again: boolean) => void }
export function DelayPage({ a, add, open }: Props) {
  const c = a.source.capture,
    file = a.source.localFile
  const available = !!(file && c && c.settings.sampling !== 'rows')
  const [demo, example] = useState(!available)
  const input = useMemo<Input>(
    () =>
      demo || !available
        ? demoInput()
        : { file: file!, plan: { capture: c!, params: a.p }, example: a.source.example },
    [a, demo],
  )
  return (
    <div className="lab">
      <section className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <Clock3 />
          </span>
          <div>
            <strong>
              {input.file.name} {input.example && <em>合成示例</em>}
            </strong>
            <small>
              {input.plan.capture.method} · {hz(input.plan.params.fs, 6)} · {num(input.plan.params.n)} 点 ×{' '}
              {input.plan.params.frames || 1} · {input.plan.params.win}
            </small>
          </div>
        </div>
        <div className="lab-actions">
          {available && (
            <button className="button sm" onClick={() => example(!demo)}>
              {demo ? '使用当前数据' : '切换示例'}
            </button>
          )}
          {file && (
            <button className="button sm" onClick={() => open(true)}>
              调整取样
            </button>
          )}
          <button className="button sm primary" onClick={() => open(false)}>
            <FileUp />
            导入波形
          </button>
        </div>
      </section>
      {!available && (
        <p className="lab-note">
          当前频谱没有可重采样的原始波形，正在展示合成 EOC 示例。导入时请选择「时钟边沿」或「固定采样率」。
        </p>
      )}
      <DelaySweep key={demo ? 'demo' : 'active'} input={input} add={add} />
    </div>
  )
}
function DelaySweep({ input, add }: { input: Input; add: Props['add'] }) {
  const { capture: c, params: original } = input.plan,
    s = c.settings
  const [points, setPoints] = useState(original.n)
  const p = { ...original, n: points }
  const scanInput = { ...input, plan: { ...input.plan, params: p } }
  const maxN = Math.min(1048576, Math.floor((c.count - p.start) / (p.frames ?? 1)))
  const table = useRef<HTMLDivElement>(null)
  const period = ns(c.minPeriod / (s.sampling === 'edge' ? s.stride : 1))
  const [start, setStart] = useState(0),
    [end, setEnd] = useState(+(period * 0.9).toPrecision(7)),
    [step, setStep] = useState(+(period / 40).toPrecision(7)),
    [tol, setTol] = useState(0.5)
  const [result, finish] = useState<DelayResult>(),
    [done, setDone] = useState(0),
    [index, choose] = useState(0)
  const { busy, run, cancel, error, warn } = useJob()
  const opts = { start: start * 1e-9, end: end * 1e-9, step: step * 1e-9, tolerance: tol }
  let count = 0,
    invalid = ''
  try {
    count = delayCount(opts)
    if (start <= -period || (s.sampling === 'grid' && start < 0) || end >= period)
      invalid = '延时必须小于触发周期。固定取样不支持负延时。'
  } catch (e) {
    invalid = (e as Error).message
  }
  const launch = () => {
    finish(undefined)
    setDone(0)
    run({ type: 'sweep', input: scanInput, opts }, (m) => {
      if (m.type === 'progress') setDone(m.done)
      if (m.type === 'swept') {
        finish(m.result)
        choose(m.result.window?.pick ?? 0)
      }
    })
  }
  useEffect(() => {
    if (input.example && !invalid && p.n <= 65536) launch()
  }, [])
  const change = (set: (v: number) => void) => (v: number) => {
    cancel()
    warn('')
    finish(undefined)
    set(v)
  }
  const chosen = result?.rows[index],
    win = result?.window
  const apply = (phase: number) =>
    run({ type: 'apply', input: scanInput, phase }, (m) => {
      if (m.type === 'loaded') add({ ...m.source, localFile: input.file, example: input.example })
    })
  useEffect(() => {
    const body = table.current
    const tr = body?.querySelector('tr.picked')
    if (!body || !tr) return
    const reveal = () => {
      const top = body.querySelector('thead')?.getBoundingClientRect().height ?? 0
      const delta = tr.getBoundingClientRect().top - body.getBoundingClientRect().top
      if (delta < top - 1 || delta + tr.clientHeight > body.clientHeight + 1) {
        // Start at a row boundary when the result list changes between table and card layouts.
        const step = Math.max(1, tr.getBoundingClientRect().height)
        const previous = Math.floor((body.clientHeight - top) / step / 2)
        const first = body.querySelectorAll('tbody tr')[Math.max(0, index - previous)]
        if (first)
          body.scrollTop += first.getBoundingClientRect().top - body.getBoundingClientRect().top - top - 1
      }
    }
    const resize = new ResizeObserver(reveal)
    resize.observe(tr)
    reveal()
    return () => resize.disconnect()
  }, [index, result])
  const inWin = (i: number) => win && i >= win.lo && i <= win.hi
  const state = (z: DelayRow, i: number) => (i === win?.pick ? '推荐' : inWin(i) ? '稳定' : label(z))
  const digital = !['volt', 'diff'].includes(s.mode)
  return (
    <>
      <div className="lab-grid">
        <Panel title="扫描设置" icon={<ScanLine />} cls="lab-controls">
          <div className="lab-fields">
            {(
              [
                ['起始延时', start, setStart],
                ['截止延时', end, setEnd],
                ['延时步长', step, setStep],
                ['平台容差', tol, setTol],
              ] as const
            ).map(([name, v, fn], i) => (
              <Field label={name} key={name}>
                <NumberBox
                  label={name}
                  value={v}
                  change={change(fn)}
                  min={i === 0 && s.sampling === 'edge' ? -period : i === 2 ? 1e-12 : 0}
                  max={i === 3 ? 10 : period}
                  unit={i === 3 ? 'dB' : 'ns'}
                />
              </Field>
            ))}
          </div>
          <Field
            label="每段 FFT 点数"
            tip="默认沿用频谱分析的点数。若延时使末尾样本不足，可略减点数后重扫。各延时统一使用此值。"
          >
            <NumberBox
              label="扫描 FFT 点数"
              value={points}
              min={64}
              max={maxN}
              step={1}
              change={change(setPoints)}
              unit={'× ' + (p.frames || 1) + ' 段'}
            />
          </Field>
          <p className="lab-note">
            周期 {timeLabel(period * 1e-9)} · {count} 个位置 ·{' '}
            {s.sampling === 'edge' ? '相对触发边沿' : '相对时间起点'}
          </p>
          {invalid && (
            <div className="error-text" role="alert">
              {invalid}
            </div>
          )}
          {busy ? (
            <button className="button full-btn" onClick={cancel}>
              停止计算 · {done}/{count}
            </button>
          ) : (
            <button className="button primary full-btn" disabled={!!invalid} onClick={launch}>
              <Play />
              开始扫描
            </button>
          )}
        </Panel>
        <Panel
          title="延时与信噪失真比"
          cls="lab-chart"
          action={
            <span className="lab-tag">
              {digital ? '码字一致性' : '模拟幅值'} · {p.win}
            </span>
          }
        >
          {result ? (
            <>
              <DelayChart result={result} index={index} choose={choose} />
              <div className="lab-key">
                <span>扫描点</span>
                <span>跳变或异常</span>
                <span>稳定区间</span>
              </div>
            </>
          ) : busy ? (
            <progress value={done} max={count || 1} />
          ) : (
            <div className="lab-empty">点击「开始扫描」对原始波形逐点取样。各点使用相同的 FFT 参数。</div>
          )}
        </Panel>
      </div>
      {error && (
        <div role="alert" className="hint warning">
          {error}
        </div>
      )}
      {result && chosen && (
        <>
          <section className={'card lab-bar verdict ' + (win ? 'good' : 'caution')}>
            <div className="lab-source">
              {win ? <CheckCircle2 /> : <TriangleAlert />}
              <div>
                <strong>
                  {win
                    ? '推荐延时 ' +
                      timeLabel(result.rows[win.pick].phase) +
                      ' · SNDR ' +
                      metric(result.rows[win.pick].sndr!) +
                      ' dB'
                    : '没有满足条件的稳定区间'}
                </strong>
                <small>
                  {win
                    ? '连续区间 ' +
                      timeLabel(result.rows[win.lo].phase) +
                      ' – ' +
                      timeLabel(result.rows[win.hi].phase) +
                      '，距最近扫描边界 ' +
                      timeLabel(Math.min(win.pick - win.lo, win.hi - win.pick) * opts.step) +
                      '。'
                    : '尝试缩小步长、增加记录长度或检查取样时钟和 FFT 范围。'}
                </small>
              </div>
            </div>
            {win && (
              <button
                className="button sm"
                disabled={busy}
                onClick={() => apply(result.rows[win.pick].phase)}
              >
                应用推荐延时
                <ArrowRight />
              </button>
            )}
          </section>
          <Panel
            title="逐点结果"
            cls="lab-table"
            action={
              <button
                className="plain"
                onClick={() =>
                  saveCSV(baseName(input.file.name) + '_delay.csv', [
                    [
                      'Delay_ns',
                      'SNDR_dB',
                      'SFDR_dBc',
                      'ENOB_bit',
                      'Changed_pct',
                      'Transitions',
                      'Near_threshold',
                      'Status',
                      'Fs_Hz',
                      'N',
                      'Window',
                      'OSR',
                      'Frames',
                      'Start',
                      'Tolerance_dB',
                    ],
                    ...result.rows.map((z, i) => [
                      ns(z.phase),
                      z.sndr,
                      Number.isFinite(z.sfdr) ? z.sfdr : '',
                      z.enob,
                      z.changed === undefined ? '' : 100 * z.changed,
                      z.transitions,
                      z.near,
                      state(z, i),
                      p.fs,
                      p.n,
                      p.win,
                      p.osr,
                      p.frames ?? 1,
                      p.start,
                      tol,
                    ]),
                  ])
                }
              >
                <Download />
                导出扫描 CSV
              </button>
            }
          >
            <div className="lab-selection">
              选中 {timeLabel(chosen.phase)} · {metric(chosen.sndr ?? NaN)} dB{' '}
              <button
                className="plain"
                disabled={busy || chosen.sndr === undefined}
                onClick={() => apply(chosen.phase)}
              >
                应用选中点
                <ArrowRight />
              </button>
            </div>
            {result.rows.some((z) => z.reason?.includes('不足')) && points > 64 && (
              <p className="lab-note">
                部分延时超出记录尾部。可减少每段 FFT 点数后重新扫描，或在仿真时多保存几个周期。
              </p>
            )}
            <div className="scroll-table readings delay-list" ref={table}>
              <table>
                <thead>
                  <tr>
                    {[
                      '延时 (ns)',
                      'SNDR (dB)',
                      'ENOB (bit)',
                      'SFDR (dBc)',
                      ...(digital ? ['码字变化率', '区间跳变数'] : []),
                      '状态',
                    ].map((n) => (
                      <th key={n}>{n}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((z, i) => (
                    <tr
                      key={i}
                      onClick={() => choose(i)}
                      className={index === i ? 'picked' : inWin(i) ? 'plateau' : ''}
                    >
                      <td>
                        <button className="plain">{ns(z.phase)}</button>
                      </td>
                      <td data-label="SNDR (dB)">{metric(z.sndr ?? NaN)}</td>
                      <td data-label="ENOB (bit)">{metric(z.enob ?? NaN)}</td>
                      <td data-label="SFDR (dBc)">{metric(z.sfdr ?? NaN)}</td>
                      {digital && (
                        <>
                          <td data-label="码字变化率">
                            {z.changed === undefined ? '—' : metric(100 * z.changed, 3) + '%'}
                          </td>
                          <td data-label="区间跳变数">{z.transitions ?? '—'}</td>
                        </>
                      )}
                      <td data-end="" className="lab-wrap">
                        {state(z, i)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </>
      )}
      <p className="lab-note">
        至少连续 3 个有效点，基波频点一致，区间内 SNDR 极差不超过容差。
        {digital ? '比较相同序号的码字，检查两点间每一路的实际跳变。' : '模拟量仅比较频谱稳定性。'}
        在接近最佳平台最低值的区间中选最宽区间的中点。裕量受扫描范围和步长限制，请结合实际转换时序复核。
      </p>
    </>
  )
}

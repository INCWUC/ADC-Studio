import React, { useEffect, useState, useRef, useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ChartNoAxesCombined,
  Download,
  Grid2X2,
  Info,
  Orbit,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react'
import {
  type Notify,
  prepareTool,
  useToolState,
  Panel,
  Select,
  Field,
  NumberBox,
  Stats,
  Range,
  Seg,
  Toggle,
  save,
  saveCSV,
} from './ui'
import { type RootPoint, closedLoopNTF, ntfResponse, ntfPower } from './models'
import { type Source, analyze, num, short, metric, clamp, tau, dbp } from './dsp'
import { Plot, minMax } from './charts'
import { Spectrum } from './spectrum'
import { useJob } from './jobs'
import { defaultSar } from './sarCore'
import {
  defaultLoop,
  ntfExperiment,
  designPreset as preset,
  gains,
  leaks,
  scanPoints,
  simulateLoop,
  loopArray,
  type ScanRow,
  type LoopConfig,
} from './nsLoop'
import { NsLab, Controls } from './nsLab'
type Props = {
  id: string
  notify: Notify
  add: (s: Source, destination?: string) => void
  current: ReturnType<typeof analyze>
}
const origin = { re: 0, im: 0 }
const root = (re: number, im = 0) => ({ re, im })
const osrs = [2, 4, 8, 16, 32, 64, 128].map((n) => [n, n + '×'] as [number, string])
function polynomial(p: number[]) {
  return p.reduce(
    (s, b, i) =>
      Math.abs(b) < 1e-7
        ? s
        : s +
          (i ? (b > 0 ? ' + ' : ' − ') : '') +
          (i && Math.abs(Math.abs(b) - 1) < 1e-7 ? '' : short(Math.abs(b), 5)) +
          ['', ' z⁻¹', ' z⁻²', ' z⁻³'][i],
    '',
  )
}
function NTF({ notify, add }: Props) {
  const [r, set] = useToolState('roots', () => preset(2))
  const [active, choose] = useState(0),
    [osr, over] = useToolState('root-osr', 16),
    [bits, bit] = useToolState('root-bits', 8),
    [mode, view] = useState('mag')
  const [stim, stimulus] = useToolState('ntf-level', -6)
  const [bound, cap] = useToolState('search-max', 2),
    [log, scale] = useState(true)
  const drag = useRef<number | null>(null)
  const plane = useRef<SVGSVGElement>(null)
  const n = r.zeros.length,
    pts = r.zeros.concat(r.poles)
  const point = pts[active] ?? origin
  const resp = useMemo(() => ntfResponse(r.zeros, r.poles, osr, bits), [r, osr, bits])
  const loop = useMemo(() => {
    const s = closedLoopNTF(resp.den, resp.num, bits, osr, stim)
    if (!s) return null
    const a = analyze(s.source, s.source.params)
    const theory = Float64Array.from({ length: a.half + 1 }, (_, k) =>
      dbp((ntfPower(r.zeros, r.poles, k / a.p.n) * 4 * (2 / 2 ** bits) ** 2) / 12 / a.p.n),
    )
    return { ...s, a, theory }
  }, [resp, stim, bits, osr])
  const maxR = Math.max(...r.poles.map(({ re, im }) => Math.hypot(re, im)))
  const stable = maxR < 1
  const label = (i: number) => (i >= n ? 'P' : 'Z') + ((i % n) + 1)
  function update(idx: number, re: number, im: number) {
    const what = idx >= n ? 'poles' : 'zeros'
    const i = idx % n,
      arr = r[what].slice()
    const x = +clamp(re, -1.26, 1.26).toFixed(3)
    const y = n < 2 || i === 2 ? 0 : +clamp(im, -1.26, 1.26).toFixed(3)
    arr[i] = root(x, y)
    if (n >= 2 && i < 2 && (y !== 0 || arr[1 - i].im !== 0)) arr[1 - i] = root(x, -y)
    set({ ...r, [what]: arr })
  }
  function move(e: React.PointerEvent<SVGSVGElement>) {
    if (drag.current === null) return
    const mat = plane.current?.getScreenCTM()
    if (!mat) return
    const v = new DOMPoint(e.clientX, e.clientY).matrixTransform(mat.inverse())
    const snap = (x: number) => (Math.abs(x - Math.round(x)) < 0.018 ? Math.round(x) : x)
    update(drag.current, snap((v.x - 148) / 100), snap((148 - v.y) / 100))
  }
  function auto() {
    // Search a real pole or a complex conjugate pair while holding the zeros fixed.
    let best = Infinity,
      poles: RootPoint[] | null = null
    const check = (arr: RootPoint[]) => {
      let v = 0
      for (let k = 0; k <= 128; k++) if (ntfPower(r.zeros, arr, k / 256) > (bound + 1e-7) ** 2) return
      for (let k = 0; k < 128; k++) v += ntfPower(r.zeros, arr, (k + 0.5) / (256 * osr))
      if (v < best) {
        best = v
        poles = arr
      }
    }
    for (let re = -0.6; re < 1; re += 0.05) {
      if (n === 1) {
        check([root(+re.toFixed(3))])
        continue
      }
      for (let im = 0; im < 0.95; im += 0.05) {
        if (Math.hypot(re, im) > 0.96) continue
        check([
          root(+re.toFixed(3), +im.toFixed(3)),
          root(+re.toFixed(3), -im.toFixed(3)),
          ...(n === 3 ? [root(0.2)] : []),
        ])
      }
    }
    if (poles && ntfResponse(r.zeros, poles, osr, bits).peak <= bound + 1e-6) {
      set({ ...r, poles })
      choose(n)
      notify('已选取网格内带内噪声最低的一组候选极点')
    } else notify('没有满足峰值约束的候选，请放宽约束或调整零点')
  }
  const graph = useMemo(
    () =>
      log
        ? Float64Array.from({ length: 2049 }, (_, i) => {
            const f = 10 ** (-4 + (Math.log10(5000) * i) / 2048)
            if (mode === 'mag') return Math.max(-160, dbp(ntfPower(r.zeros, r.poles, f)))
            const arg = (o: RootPoint) =>
              Math.atan2(
                o.re * Math.sin(tau * f) - o.im * Math.cos(tau * f),
                1 - o.re * Math.cos(tau * f) - o.im * Math.sin(tau * f),
              )
            const a = r.zeros.reduce((v, k) => v + arg(k), 0) - r.poles.reduce((v, k) => v + arg(k), 0)
            return (Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI
          })
        : mode === 'mag'
          ? resp.mag
          : resp.phase,
    [r, resp, mode, log],
  )
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['理论 SQNR', stable ? metric(resp.sqnr) : '—', 'dB'],
            ['带内量化噪声', stable ? short(resp.noise * 1e6, 4) : '—', 'µFS rms'],
            ['最大 |NTF|', short(resp.peak, 3)],
            ['最大极点模', short(maxR, 4)],
          ]}
        />
        <section className="card roots-wrap">
          <div className="zplane">
            <div>
              <h3>
                <Orbit />Z 平面
              </h3>
              <span>拖动零极点</span>
            </div>
            <svg
              ref={plane}
              viewBox="0 0 296 296"
              className="root-svg"
              onPointerMove={move}
              onPointerUp={() => (drag.current = null)}
              onPointerCancel={() => (drag.current = null)}
              aria-label="可拖动零极点的 Z 平面"
              role="img"
            >
              {[0.25, 0.5, 0.75, 1, 1.25].map((t) => (
                <circle
                  key={t}
                  cx={148}
                  cy={148}
                  r={100 * t}
                  stroke={t === 1 ? '#6380a9' : '#2d405d'}
                  strokeDasharray={t === 1 ? '' : '3 4'}
                  fill="none"
                />
              ))}
              <path stroke="#475f7b" d="M8 148H288M148 8V288" />
              {[-1, -0.5, 0.5, 1].map((t) => (
                <g key={t}>
                  <text textAnchor="middle" x={148 + t * 100} y={166}>
                    {t}
                  </text>
                  <text textAnchor="end" x={142} y={152 - t * 100}>
                    {t}
                  </text>
                </g>
              ))}
              <text x={276} y={141}>
                Re
              </text>
              <text x={157} y={14}>
                Im
              </text>
              {pts
                .map((pt, i) => ({ pt, i }))
                .sort((a, b) => Number(a.i === active) - Number(b.i === active))
                .map(({ pt, i }) => (
                  <g
                    key={i}
                    className="root-handle"
                    transform={`translate(${148 + pt.re * 100} ${148 - pt.im * 100})`}
                    onPointerDown={(e) => {
                      e.preventDefault()
                      plane.current?.setPointerCapture(e.pointerId)
                      drag.current = i
                      choose(i)
                    }}
                  >
                    <circle
                      r={13}
                      fill={i === active ? '#558fff3b' : 'transparent'}
                      stroke={i === active ? '#6e9eff' : 'none'}
                    />
                    {i < n ? (
                      <circle r="6" fill="#101e35" stroke="#47e6c6" strokeWidth="2.3" />
                    ) : (
                      <path
                        d="M-5 -5l10 10M-5 5l10 -10"
                        stroke="#ffb55c"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    )}
                  </g>
                ))}
            </svg>
            <div className="root-key">
              <span>○　零点</span>
              <span>×　极点</span>
            </div>
          </div>
          <div className="root-response">
            <div className="inline-actions">
              <h3>NTF 响应</h3>
              <Seg
                small
                active={mode}
                set={view}
                items={[
                  ['mag', '幅频'],
                  ['phase', '相频'],
                ]}
              />
            </div>
            <Plot
              lines={[{ label: mode === 'mag' ? '幅度' : '相位', y: graph }]}
              log={log}
              x0={log ? -4 : 0}
              x1={log ? Math.log10(0.5) : 0.5}
              min={mode === 'mag' ? Math.max(-160, Math.floor(minMax(graph)[0] / 20) * 20) : -180}
              max={mode === 'mag' ? Math.max(20, Math.ceil(minMax(graph)[1] / 20) * 20) : 180}
              yLabel={mode === 'mag' ? 'dB' : 'deg'}
              xLabel={'f / fs' + (log ? '（对数）' : '')}
            />
            <Toggle name="对数频率轴" checked={log} change={scale} />
          </div>
        </section>
        <Panel
          title="传递函数"
          icon={<ChartNoAxesCombined />}
          action={
            <button
              className="plain"
              onClick={() =>
                save(
                  'ntf.json',
                  JSON.stringify(
                    { osr, bits, stim, ...r, numerator: resp.num, denominator: resp.den },
                    null,
                    2,
                  ),
                  'application/json',
                )
              }
            >
              <Download />
              导出系数
            </button>
          }
        >
          <div className="transfer">
            <b>NTF(z) =</b>
            <div>
              <span>{polynomial(resp.num)}</span>
              <span>{polynomial(resp.den)}</span>
            </div>
          </div>
          <div className={'hint ' + (stable ? '' : 'warning')}>
            {stable ? <Info /> : <AlertTriangle />}
            {stable
              ? '所有极点在单位圆内。理论值按满量程正弦、独立白量化误差与数值带内积分估算，未验证非线性环路稳定性。'
              : '存在位于单位圆上或圆外的极点，请重新检查线性模型，暂不报告理论 SQNR。'}
          </div>
          <p className="small-note" style={{ marginTop: 13 }}>
            若误差定义为量化输出减量化输入，且量化器输入为 x − H(z)e，单位 STF 下候选误差反馈滤波器为 H(z) = 1
            − NTF(z)。实际电路还需检查系数、延时、满幅过载与稳定性。
          </p>
        </Panel>
        {stable && loop ? (
          <>
            <div className="card studio-actions">
              <b>闭环验证</b>
              <span>
                {loop.clipped ? '过载 ' + loop.clipped + ' 点' : '带内 SNDR ' + metric(loop.a.sndr) + ' dB'}
              </span>
              <button className="button sm primary" onClick={() => add(loop.source)}>
                送入频谱分析
                <ArrowRight />
              </button>
            </div>
            <Spectrum
              id="custom-ntf"
              a={loop.a}
              reference={loop.theory}
              markers={false}
              floor={false}
              band={false}
              notify={notify}
            />
            <div className="hint">
              <Info />
              紫线表示白量化误差通过 NTF 后的单频点期望电平。蓝线来自 H = 1 − NTF 的闭环均匀量化器，16
              MS/s、16,384 点。输入 {stim} dBFS，最大反馈 {short(loop.peak)}{' '}
              LSB。有限长度、闲置音和过载会造成与白噪声预测的偏差。
            </div>
          </>
        ) : (
          <div className="hint warning">
            <AlertTriangle />
            当前结构线性极点不稳定，或闭环信号超过 32 FS，已暂停闭环结果展示。请调整零极点或减小输入幅度。
          </div>
        )}
      </div>
      <div className="tool-controls">
        <Panel
          title="零极点设置"
          icon={<SlidersHorizontal />}
          reset={() => {
            set(preset(2))
            choose(0)
            over(16)
            bit(8)
            cap(2)
            stimulus(-6)
          }}
        >
          <Field label="整形阶数">
            <Seg
              active={n}
              items={[
                [1, '一阶'],
                [2, '二阶'],
                [3, '三阶'],
              ]}
              set={(v) => {
                set(preset(v))
                choose(0)
              }}
            />
          </Field>
          <Field label="编辑坐标">
            <div className="point-picker">
              {pts.map((_point, i) => (
                <button key={i} className={active === i ? 'active' : ''} onClick={() => choose(i)}>
                  {label(i)}
                </button>
              ))}
            </div>
          </Field>
          <div className="root-input">
            <Field label="实部">
              <NumberBox
                label="实部"
                value={point.re}
                min={-1.26}
                max={1.26}
                change={(x) => update(active, x, point.im)}
              />
            </Field>
            {n > 1 && active % n < 2 && (
              <Field label="虚部">
                <NumberBox
                  label="虚部"
                  value={point.im}
                  min={-1.26}
                  max={1.26}
                  change={(v) => update(active, point.re, v)}
                />
              </Field>
            )}
          </div>
          <p className="small-note">前两个同类复根按共轭对联动。单个根限制在实轴上。</p>
          <Field label="过采样率 OSR">
            <Select label="过采样率 OSR" value={osr} items={osrs} change={over} />
          </Field>
          <Range label="量化位数" min={1} max={16} value={bits} unit="bit" change={bit} />
          <Range
            label="闭环测试幅度"
            min={-40}
            max={-0.5}
            step={0.5}
            value={stim}
            unit="dBFS"
            change={stimulus}
          />
        </Panel>
        <Panel title="逐拍验证">
          <button
            className="button primary full-btn"
            disabled={!stable || bits < 4 || bits > 14}
            onClick={() => {
              prepareTool('ns-design', defaultLoop, () => ntfExperiment(r, bits, osr, stim))
              location.hash = 'ns'
            }}
          >
            送入架构仿真 <ArrowRight />
          </button>
          <p className="small-note">
            以当前零极点、OSR 和激励新建独立二进制闭环，替换上次仿真配置。支持 4–14 bit 和单位圆内的极点。
          </p>
        </Panel>
        <Panel title="极点搜索" icon={<Sparkles />}>
          <Range label="峰值上限" min={1.1} max={6} step={0.1} value={bound} change={cap} />
          <button className="button primary full-btn" onClick={auto}>
            搜索候选极点
          </button>
          <p className="small-note">
            固定零点，在离散网格内最小化带内量化噪声。三阶时第三极点固定为 0.2，仅搜索前两极点。
          </p>
        </Panel>
      </div>
    </div>
  )
}

// The legend and every cell use the same piecewise sRGB scale.
const heatRamp = ['#d8f5f6', '#90dbec', '#509cf1', '#2f66d3', '#253ead']
function heatColor(frac: number) {
  const n = frac * (heatRamp.length - 1)
  const i = Math.min(Math.floor(n), heatRamp.length - 2)
  return {
    backgroundColor: `color-mix(in srgb, ${heatRamp[i + 1]} ${(n - i) * 100}%, ${heatRamp[i]})`,
    color: frac >= 0.688 ? '#fff' : frac > 0.57 ? '#010409' : '#082044',
  }
}
function Sweep({ add }: Props) {
  const [design, set] = useToolState('ns-design', defaultLoop)
  const [sar] = useToolState('sar-lab', defaultSar)
  const fallback = design.loop === 'SAR' || design.loop === 'Custom'
  const p = useMemo<LoopConfig>(() => (fallback ? { ...design, loop: 'CIFF' } : design), [design])
  const a = useMemo(() => loopArray(p, sar), [p, sar])
  const job = useJob()
  const cases = useMemo(() => scanPoints(p, 'grid'), [p])
  const [list, keep] = useState<ScanRow[]>([])
  const [spot, pick] = useState<number>()
  const [again, restart] = useState(0)
  useEffect(() => {
    keep([])
    pick(undefined)
    const timer = window.setTimeout(
      () =>
        job.run({ type: 'loop-scan', mode: 'grid', p, sar }, (m) => {
          if (m.type === 'scan-row') keep((r) => [...r, m.row])
        }),
      90,
    )
    return () => {
      clearTimeout(timer)
      job.cancel()
    }
  }, [p, sar, again])
  const valid = list.flatMap((v) => (!v.error && v.sndr !== undefined ? [v.sndr] : []))
  const high = Math.max(...valid),
    low = Math.min(...valid)
  const best = list.findIndex((v) => !v.error && v.sndr === high)
  const focus = spot ?? Math.max(0, best)
  const c = cases[focus].p
  const selected = list[focus]
  const apply = () => {
    set(c)
    location.hash = 'ns'
  }
  return (
    <div className="lab sar-lab">
      <div className="tool-layout">
        <div className="tool-main">
          <Stats
            items={[
              ['最高有效 SNDR', metric(high), 'dB'],
              ['选中增益 G', metric(c.gain)],
              ['选中泄漏', short(c.leak * 100, 1), '%'],
              ['选中 SNDR', metric(selected?.sndr ?? NaN), 'dB'],
            ]}
          />
          <Panel
            title="SNDR 热力图"
            icon={<Grid2X2 />}
            action={
              <button
                className="plain"
                disabled={!list.length}
                onClick={() =>
                  saveCSV('sweep.csv', [
                    [
                      'loop',
                      'G',
                      'leak',
                      'sndr_dB',
                      'clips',
                      'seed',
                      'fs_Hz',
                      'fin_Hz',
                      'OSR',
                      'n',
                      'limited',
                      'rail',
                      'status',
                    ],
                    ...list.map((v, i) => [
                      p.loop,
                      cases[i].p.gain,
                      cases[i].p.leak,
                      Number.isFinite(v.sndr) ? v.sndr : '',
                      v.clips,
                      p.seed,
                      a.c.fs * 1e6,
                      v.fin,
                      p.osr,
                      p.n,
                      v.limited,
                      v.rail,
                      v.error,
                    ]),
                  ])
                }
              >
                <Download />
                导出 {list.length} 点
              </button>
            }
          >
            <div className="heat-label">环路泄漏 (%)</div>
            <div className="heat-scroll">
              <div className="heat-table">
                {leaks.map((l, k) => (
                  <React.Fragment key={l}>
                    <span>{short(l * 100, 1)}</span>
                    {gains.map((g, j) => {
                      const i = k * gains.length + j,
                        cell = list[i]
                      const good = cell && !cell.error
                      const frac = good ? (cell.sndr! - low) / (high - low || 1) : 0
                      return (
                        <button
                          key={j}
                          disabled={!cell}
                          onClick={() => pick(i)}
                          className={focus === i ? 'active' : ''}
                          aria-pressed={focus === i}
                          aria-label={'增益 ' + metric(g) + ' 泄漏 ' + short(l * 100) + '%'}
                          title={
                            cell?.error ||
                            (cell ? 'G = ' + metric(g) + ' · ' + metric(cell.sndr!) + ' dB' : '等待计算')
                          }
                          style={
                            good
                              ? heatColor(frac)
                              : cell
                                ? { color: 'var(--red)', backgroundColor: 'var(--blush)' }
                                : undefined
                          }
                        >
                          {cell ? (good ? metric(cell.sndr!, 1) : '—') : '·'}
                        </button>
                      )
                    })}
                  </React.Fragment>
                ))}
                <span />
                {gains.map((g) => (
                  <span key={g}>{metric(g)}</span>
                ))}
              </div>
            </div>
            <div className="heat-foot">{p.loop === 'Hybrid' ? 'EF ' : ''}反馈增益 G</div>
            <div className="inline-actions">
              <div className="gradient-key">
                {metric(low, 1)}
                <div style={{ background: 'linear-gradient(to right, ' + heatRamp.join(',') + ')' }} />
                {metric(high, 1)} dB
              </div>
              <button className="button sm" disabled={best < 0} onClick={() => pick(best)}>
                定位最佳点
              </button>
            </div>
            <div className="lab-actions">
              <span className="lab-note">
                已完成 {list.length} / {cases.length}　有效 {valid.length} 组
              </span>
              {job.busy ? (
                <button className="plain" onClick={job.cancel}>
                  停止扫描
                </button>
              ) : (
                list.length < cases.length && (
                  <button className="plain" onClick={() => restart((n) => n + 1)}>
                    重新扫描
                  </button>
                )
              )}
            </div>
            {job.busy && <progress max={cases.length} value={list.length} />}
            {job.error && (
              <div className="error-text" role="alert">
                {job.error}
              </div>
            )}
          </Panel>
          <div className="card studio-actions">
            <span>
              G = {metric(c.gain)} · 泄漏 {short(c.leak * 100, 1)}% ·{' '}
              {selected ? selected.error || metric(selected.sndr!) + ' dB' : '等待计算'}
            </span>
            <div className="lab-actions">
              <button className="button sm" onClick={apply} disabled={selected?.sndr === undefined}>
                应用到闭环
              </button>
              <button
                className="button primary sm"
                disabled={selected?.sndr === undefined}
                onClick={() => add(simulateLoop(c, sar).source)}
              >
                查看所选频谱
                <ArrowRight />
              </button>
            </div>
          </div>
          <div className="hint">
            <Info />
            <div>
              {fallback && <p>原架构没有可扫的增益与泄漏，当前用一阶 CIFF 预览。</p>}
              使用架构仿真的 {num(p.n)} 点、{p.win}{' '}
              窗和同一随机种子。修改右侧设置会同步实验室，点击「应用到闭环」后更新增益与泄漏。越界、限幅或无法计算的点不参与排序。
            </div>
          </div>
        </div>
        <Controls
          p={p}
          a={a}
          patch={(x) => {
            set({ ...p, ...x })
            pick(undefined)
          }}
          noise={false}
          sweep
        />
      </div>
    </div>
  )
}
export function StudioTools(p: Props) {
  if (p.id === 'ntf') return <NTF {...p} />
  if (p.id === 'sweep') return <Sweep {...p} />
  return <NsLab {...p} noise={p.id === 'error'} />
}

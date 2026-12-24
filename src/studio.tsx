import React, { useState, useRef, useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ChartNoAxesCombined,
  CircuitBoard,
  Download,
  Grid2X2,
  Info,
  Orbit,
  SlidersHorizontal,
  Sparkles,
  Waves,
  Waypoints,
} from 'lucide-react'
import {
  type Notify,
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
import {
  type RootPoint,
  closedLoopNTF,
  ntfResponse,
  ntfPower,
  simulate,
  loops,
  simDefault,
  type Sim,
} from './models'
import { type Source, analyze, hz, short, metric, clamp, tau, dbp } from './dsp'
import { Plot, minMax } from './charts'
import { Spectrum } from './spectrum'
type Props = { id: string; notify: Notify; add: (s: Source) => void }
const origin = { re: 0, im: 0 }
const root = (re: number, im = 0) => ({ re, im })
const osrs = [2, 4, 8, 16, 32, 64, 128].map((n) => [n, n + '×'] as [number, string])
function preset(order: number) {
  const zeros = Array.from({ length: order }, () => root(1))
  const poles =
    order === 1 ? [root(0.25)] : [root(0.38, 0.36), root(0.38, -0.36), ...(order === 3 ? [root(0.18)] : [])]
  return { zeros, poles }
}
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
                  JSON.stringify({ osr, bits, ...r, numerator: resp.num, denominator: resp.den }, null, 2),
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

const descriptions: Record<Sim['loop'], string> = {
  SAR: '无反馈。每个采样周期完成从最高位到最低位的逐次试探，输出量化区间的中点码。',
  EF1: '一阶误差反馈，反馈项为 g × r[n−1]，g = G × (1 − 泄漏)。理想 NTF = 1 − g z⁻¹。',
  EF2: '二阶误差反馈，反馈项为 2g × r[n−1] − g² × r[n−2]，g = G × (1 − 泄漏)。理想 NTF = (1 − g z⁻¹)²。',
  EF3: '三阶误差反馈，反馈项为 3g × r[n−1] − 3g² × r[n−2] + g³ × r[n−3]，g = G × (1 − 泄漏)。理想 NTF = (1 − g z⁻¹)³。超量程可能引起发散，反馈量绝对值限制在 32 FS，仅用于诊断。',
  CIFF: '积分状态 s[n+1] = (1 − 泄漏) × s[n] + x[n] − yDAC[n]。比较器前馈输入为 x + Gs，理想 NTF = (1 − a z⁻¹) / (1 − (a − G) z⁻¹)，其中 a = 1 − 泄漏。',
  Passive:
    '无源衰减等效模型，一阶残差反馈系数 g = G × α × (1 − 泄漏)。用于观察电荷共享衰减，不包含采样热噪声或开关寄生。',
}
function ExperimentControls({
  p,
  set,
  reset,
  seed = false,
  sweep = false,
}: {
  p: Sim
  set: (p: Sim) => void
  reset: () => void
  seed?: boolean
  sweep?: boolean
}) {
  return (
    <div className="tool-controls">
      <Panel title="转换器参数" icon={<SlidersHorizontal />} reset={reset}>
        <Field label="架构">
          <Select
            label="架构"
            items={sweep ? loops.slice(1) : loops}
            value={p.loop}
            change={(loop) => set({ ...p, loop })}
          />
        </Field>
        <Field label="采样频率">
          <NumberBox
            label="采样频率"
            value={p.fs / 1e6}
            min={0.000001}
            max={1e4}
            unit="MHz"
            change={(fs) => set({ ...p, fs: fs * 1e6 })}
          />
        </Field>
        <Field label="过采样率 OSR">
          <Select label="过采样率 OSR" items={osrs} value={p.osr} change={(osr) => set({ ...p, osr })} />
        </Field>
        <Range
          label="SAR 位数"
          min={4}
          max={14}
          value={p.bits}
          unit="bit"
          change={(bits) => set({ ...p, bits })}
        />
        <Range
          label="输入幅度"
          min={-36}
          max={-0.5}
          step={0.5}
          unit="dBFS"
          value={p.level}
          change={(level) => set({ ...p, level })}
        />
      </Panel>
      <Panel title="环路与非理想项" icon={<Waypoints />}>
        {p.loop !== 'SAR' && !sweep && (
          <>
            <Range
              label="反馈增益 G"
              min={0}
              max={p.loop === 'EF2' ? 1.03 : 1.2}
              value={p.gain}
              step={0.01}
              change={(gain) => set({ ...p, gain })}
            />
            <Range
              label="环路泄漏"
              min={0}
              max={30}
              value={+(p.leak * 100).toFixed(3)}
              unit="%"
              step={0.5}
              change={(l) => set({ ...p, leak: l / 100 })}
            />
          </>
        )}
        {p.loop === 'Passive' && (
          <Range
            label="共享系数 α"
            min={0.1}
            max={1}
            value={p.alpha}
            step={0.01}
            change={(alpha) => set({ ...p, alpha })}
          />
        )}
        <Range
          label="比较器噪声"
          min={0}
          max={0.5}
          step={0.005}
          value={p.noise}
          unit="LSB"
          change={(noise) => set({ ...p, noise })}
        />
        <Range
          label="单位电容失配 σ"
          min={0}
          max={3}
          value={p.cap}
          step={0.05}
          unit="%"
          change={(cap) => set({ ...p, cap })}
        />
        {seed && (
          <Field label="随机种子">
            <NumberBox
              label="随机种子"
              min={1}
              max={1e7}
              step={1}
              value={p.seed}
              change={(s) => set({ ...p, seed: s })}
            />
          </Field>
        )}
        <p className="small-note">
          更改参数后自动重算。每次转换共用一个比较器输入偏差样本，DAC 失配在单次实验中保持固定。
        </p>
      </Panel>
    </div>
  )
}
function Experiment({ id, add, notify }: Props) {
  const error = id === 'error'
  const init = error ? { ...simDefault, noise: 0.08, leak: 0.055, cap: 1 } : simDefault
  const [p, set] = useToolState<Sim>(id + '-sim', init),
    [band, zoom] = useToolState(id + '-band', false),
    [overlay, contrast] = useToolState(id + '-reference', true)
  const result = useMemo(() => simulate(p), [p]),
    a = useMemo(() => analyze(result.source, result.source.params), [result])
  const ref = useMemo(() => {
    const ideal = error ? { ...p, noise: 0, cap: 0, leak: 0, gain: 1 } : { ...p, loop: 'SAR' as const }
    const s = simulate(ideal).source
    return analyze(s, s.params)
  }, [p, error])
  const delta = a.sndr - ref.sndr
  const desc = error ? '同架构无误差参考' : '普通 SAR 对照'
  const [low, high] = minMax(result.state)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['带内 SNDR', metric(a.sndr), 'dB'],
            ['有效位数', metric(a.enob), 'bit'],
            ['相对参考', Number.isFinite(delta) ? (delta > 0 ? '+' : '') + metric(delta) : '—', 'dB'],
            ['输入频率', hz(a.tones[0].freq, 4)],
          ]}
        />
        {result.clips > 0 && (
          <div className="hint warning">
            <AlertTriangle />
            {numText(result.clips)} 个样本超量程，指标含削顶误差。请降低输入幅度或调整环路参数。
          </div>
        )}
        <Spectrum
          id="loop"
          a={a}
          compare={overlay ? ref : undefined}
          markers={false}
          floor={false}
          band={band}
          notify={notify}
        />
        <div className="card studio-actions">
          <Toggle name="仅看带内" checked={band} change={zoom} />
          <Toggle name={desc} checked={overlay} change={contrast} />
          <button className="button primary sm" onClick={() => add(result.source)}>
            送入频谱分析
            <ArrowRight />
          </button>
        </div>
        <Panel
          title="模型说明"
          icon={<CircuitBoard />}
          action={
            <button
              className="plain"
              onClick={() =>
                save(
                  'ns_sar_model.json',
                  JSON.stringify(
                    {
                      config: p,
                      fs: p.fs,
                      fin: a.tones[0].freq,
                      n: a.p.n,
                      overloads: result.clips,
                      sndr: a.sndr,
                      reference: ref.sndr,
                    },
                    null,
                    2,
                  ),
                  'application/json',
                )
              }
            >
              <Download />
              导出参数
            </button>
          }
        >
          <div className="card-text">
            <p>{descriptions[p.loop]}</p>
            <p>
              残差 r 定义为未加比较噪声的量化器输入减实际 DAC
              反馈值。每次试探使用失配后的权重，数字输出按理想位权重构。参考曲线为{desc}，SNDR 为{' '}
              {metric(ref.sndr)} dB。
            </p>
            <p>
              模型丢弃 256 个启动样本，之后取 16,384 点，单音相干采样、矩形窗。反馈量范围为 {short(low)} 至{' '}
              {short(high)} LSB。行为模型不代表具体芯片或晶体管级实测。
            </p>
          </div>
        </Panel>
        <Panel
          title="内部节点"
          icon={<Waves />}
          action={
            <button
              className="plain"
              onClick={() =>
                saveCSV('loop_state.csv', [
                  ['n', 'output', 'residue_LSB', 'feedback_LSB'],
                  ...Array.from(result.state, (x, i) => [i, a.x[i], result.residual[i], x]),
                ])
              }
            >
              <Download />
              完整码流
            </button>
          }
        >
          <Plot
            lines={[
              { y: result.residual.slice(0, 128), label: '残差' },
              { y: result.state.slice(0, 128), label: '反馈' },
            ]}
            xLabel="样本序号"
            yLabel="幅度 (LSB)"
          />
        </Panel>
      </div>
      <ExperimentControls
        p={p}
        set={(x) => set(x.loop === 'EF2' ? { ...x, gain: Math.min(1.03, x.gain) } : x)}
        reset={() => set(init)}
        seed
      />
    </div>
  )
}
function numText(x: number) {
  return x.toLocaleString('en-US')
}
const gains = Array.from({ length: 11 }, (_, i) => 0.6 + 0.04 * i)
const leaks = Array.from({ length: 9 }, (_, i) => (8 - i) * 0.025)
function Sweep({ add }: Props) {
  const [p, set] = useToolState<Sim>('sweep-config', { ...simDefault, loop: 'CIFF' }),
    [spot, pick] = useToolState<number | undefined>('sweep-point', undefined)
  const { list, best, low, high } = useMemo(() => {
    const list = leaks.flatMap((leak) =>
      gains.map((gain) => {
        const run = simulate({ ...p, leak, gain }, 4096)
        const a = analyze(run.source, run.source.params)
        return { gain, leak, score: a.sndr, clips: run.clips }
      }),
    )
    const valid = list.filter((x) => !x.clips && Number.isFinite(x.score))
    const values = valid.map((x) => x.score)
    const low = Math.min(...values),
      high = Math.max(...values)
    const best = list.findIndex((o) => o.score === high && !o.clips)
    return { list, best, low, high }
  }, [p])
  const focus = spot ?? Math.max(0, best),
    c = list[focus]
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['最高有效 SNDR', metric(high), 'dB'],
            ['选中增益 G', metric(c.gain)],
            ['选中泄漏', short(c.leak * 100, 1), '%'],
            ['选中 SNDR', metric(c.score), 'dB'],
          ]}
        />
        <Panel
          title="SNDR 热力图"
          icon={<Grid2X2 />}
          action={
            <button
              className="plain"
              onClick={() =>
                saveCSV('sweep.csv', [
                  ['loop', 'G', 'leak', 'sndr_dB', 'clips', 'seed'],
                  ...list.map((o) => [p.loop, o.gain, o.leak, o.score, o.clips, p.seed]),
                ])
              }
            >
              <Download />
              导出 99 点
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
                      cell = list[i],
                      frac = (cell.score - low) / (high - low || 1)
                    const valid = Number.isFinite(cell.score) && !cell.clips
                    return (
                      <button
                        key={j}
                        onClick={() => pick(i)}
                        className={focus === i ? 'active' : ''}
                        aria-pressed={focus === i}
                        aria-label={'增益 ' + metric(g) + ' 泄漏 ' + short(l * 100) + '%'}
                        title={'G = ' + metric(g) + ' · ' + metric(cell.score) + ' dB'}
                        style={{
                          color: valid && frac > 0.65 ? 'white' : '#1a3e62',
                          backgroundColor: valid
                            ? 'hsl(' + (185 + frac * 43) + ' 85% ' + (95 - 48 * frac) + '%)'
                            : '#f1efef',
                        }}
                      >
                        {valid ? metric(cell.score, 1) : '—'}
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
          <div className="heat-foot">反馈增益 G</div>
          <div className="inline-actions">
            <div className="gradient-key">
              {metric(low, 1)} <div /> {metric(high, 1)} dB
            </div>
            <button className="button sm" disabled={best < 0} onClick={() => pick(best)}>
              定位最佳点
            </button>
          </div>
        </Panel>
        <div className="card studio-actions">
          <span>
            G = {metric(c.gain)}　·　泄漏 {short(c.leak * 100, 1)}%　·　
            {c.clips ? '过载 ' + c.clips + ' 点' : metric(c.score) + ' dB'}
          </span>
          <button
            className="button sm primary"
            onClick={() => add(simulate({ ...p, gain: c.gain, leak: c.leak }, 4096).source)}
          >
            查看所选频谱
            <ArrowRight />
          </button>
        </div>
        <div className="hint">
          <Info />
          固定种子，逐点计算 4,096 个样本的相干单音带内
          SNDR。点击格子查看该参数组。过载或无效点用横线表示，不参与排序。网格最佳值仅适用于当前条件。
        </div>
      </div>
      <ExperimentControls
        p={p}
        set={(x) => {
          set(x)
          pick(undefined)
        }}
        reset={() => {
          set({ ...simDefault, loop: 'CIFF' })
          pick(undefined)
        }}
        sweep
        seed
      />
    </div>
  )
}
export function StudioTools(p: Props) {
  if (p.id === 'ntf') return <NTF {...p} />
  if (p.id === 'sweep') return <Sweep {...p} />
  return <Experiment {...p} />
}

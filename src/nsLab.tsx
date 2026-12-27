import { useEffect, useMemo, useState, useRef } from 'react'
import {
  ArrowRight,
  AlertTriangle,
  Download,
  Upload,
  SlidersHorizontal,
  Waypoints,
  CircuitBoard,
  Dices,
  ChevronDown,
  Info,
} from 'lucide-react'
import { analyze, hz, metric, num, short, winTypes, windowNames, type Source } from './dsp'
import {
  useToolState,
  Panel,
  Seg,
  Stats,
  Toggle,
  Field,
  Select,
  NumberBox,
  save,
  Modal,
  type Notify,
} from './ui'
import { Spectrum } from './spectrum'
import { useJob } from './jobs'
import { defaultSar, type SarConfig, type Network } from './sarCore'
import { box } from './sarWidgets'
import {
  readLoopDesign,
  matchRecord,
  omitKeys,
  omissions,
  architectures,
  checkLoop,
  defaultLoop,
  ktc,
  lengths,
  loopArray,
  loopBin,
  loopTheory,
  nearestBin,
  oversampling,
  type Baseline,
  type LoopConfig,
  type Experiment,
} from './nsLoop'
import { ProbePanel, ResponsePanel, ScanPanel, saveNodes } from './nsProbe'

function LoadDesign({ apply }: { apply: (v: ReturnType<typeof readLoopDesign>) => void }) {
  const input = useRef<HTMLInputElement>(null)
  const [pending, show] = useState<ReturnType<typeof readLoopDesign>>()
  const [error, warn] = useState('')
  const open = async (f: File) => {
    warn('')
    try {
      if (f.size > 131072) throw Error('设计文件过大。')
      show(readLoopDesign(await f.text()))
    } catch (e) {
      warn(e instanceof SyntaxError ? '无法解析 JSON。请核对设计文件。' : (e as Error).message)
    }
  }
  const close = () => {
    show(undefined)
    warn('')
  }
  return (
    <>
      <input
        hidden
        ref={input}
        aria-label="选择闭环设计文件"
        type="file"
        accept=".json"
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (file) void open(file)
        }}
      />
      <button className="plain" onClick={() => input.current?.click()}>
        <Upload />
        读入设计
      </button>
      {(pending || error) && (
        <Modal title="载入闭环设计" usage="load" close={close}>
          <div className="stack">
            {error ? (
              <div role="alert" className="error-text">
                {error}
              </div>
            ) : (
              pending && (
                <>
                  <b>
                    {architectures.find(([k]) => k === pending.config.loop)![1]} ·{' '}
                    {pending.sar?.bits ?? pending.config.bits} bit · OSR {pending.config.osr}
                  </b>
                  <p className="lab-note">
                    将替换当前闭环设置并重新仿真。
                    {pending.sar
                      ? '此设计也将更新共享 SAR 阵列，请重新核对已载入的外部判决记录。'
                      : '独立二进制阵列，保留共享 SAR 设计。'}
                  </p>
                  <button
                    className="button primary"
                    onClick={() => {
                      apply(pending)
                      close()
                    }}
                  >
                    应用闭环设计
                  </button>
                </>
              )
            )}
            <button className="button" onClick={close}>
              取消
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}

type Options = {
  p: LoopConfig
  a: Network
  patch: (next: Partial<LoopConfig>) => void
  noise: boolean
  sweep?: boolean
}
const pairs = (arr: number[], suffix = '') => arr.map((v) => [v, num(v) + suffix] as const)
function Noise({ p, a, patch }: Options) {
  return (
    <Panel
      cls="lab-controls"
      title="非理想项"
      icon={<Dices />}
      action={
        <button
          className="plain"
          onClick={() => patch({ noise: 0, sampleNoise: 0, resNoise: 0, thermal: false, jitter: 0 })}
        >
          关闭随机噪声
        </button>
      }
    >
      {box('逐拍比较噪声', p.noise, (noise) => patch({ noise }), 0, 20, 'LSB')}
      {box('采样噪声', p.sampleNoise, (sampleNoise) => patch({ sampleNoise }), 0, 20, 'LSB')}
      {p.loop !== 'SAR' && box('残差存储噪声', p.resNoise, (resNoise) => patch({ resNoise }), 0, 20, 'LSB')}
      {box('时钟抖动', p.jitter, (jitter) => patch({ jitter }), 0, 1e6, 'ps')}
      <Toggle name="叠加 kT/C 噪声" checked={p.thermal} change={(thermal) => patch({ thermal })} />
      {p.thermal && (
        <>
          {box('等效采样电容', p.cs, (cs) => patch({ cs }), 0.01, 1e9, 'fF')}
          {box('温度', p.temperature, (temperature) => patch({ temperature }), -273.15, 1000, '°C')}
          <p className="lab-note">
            按单端等效电容和 {a.c.vref} V 满量程计入 {short(ktc(p, a), 6)} LSB
            rms。若采样噪声已含热噪声，请关闭此项。
          </p>
        </>
      )}
      {box('噪声种子', p.seed, (seed) => patch({ seed }), 1, 1e8, '', true)}
      <p className="lab-note">
        各项填 RMS 值。每拍独立抽取比较噪声，采样与存储噪声每周期各取一次。阵列失配由共享 SAR 设计控制。
      </p>
    </Panel>
  )
}
export function Controls(props: Options) {
  const { p, patch, a, noise } = props
  const maxBin = p.n / (2 * p.osr) - 1,
    df = (a.c.fs * 1e6) / p.n
  const setScale = (n: number, osr: number) =>
    patch({ n, osr, bin: p.bin ? nearestBin((p.bin * n) / p.n, n, osr) : 0 })
  return (
    <div className="tool-controls ns-options" id="loop-options">
      <Panel
        cls="lab-controls"
        title="闭环配置"
        icon={<SlidersHorizontal />}
        reset={() => patch(defaultLoop())}
      >
        <Field label="架构">
          <Select
            label="架构"
            items={props.sweep ? architectures.filter(([v]) => v !== 'SAR' && v !== 'Custom') : architectures}
            value={p.loop}
            change={(loop) => patch({ loop })}
          />
        </Field>
        <Field label="逐拍量化器">
          <Seg
            small
            active={p.shared ? 'shared' : 'binary'}
            set={(v) => {
              if ((v === 'shared') !== p.shared)
                patch({ shared: v === 'shared', output: 'nominal', omit: [], quantized: false })
            }}
            items={[
              ['binary', '理想二进制'],
              ['shared', '共享 SAR'],
            ]}
          />
        </Field>
        {p.shared ? (
          <div className="ns-chip">
            <b>
              {a.c.bits} bit · {a.n} 拍 · {a.c.fs} MS/s
            </b>
            <p>
              {a.c.sections} 段阵列 · σ {a.c.sigma}% · 失调 {a.c.offset} LSB
              <br />
              建立 {a.c.time} ns · τ {a.c.tau} ns
            </p>
            <a href="#cdac" className="plain">
              编辑阵列 <ArrowRight />
            </a>
          </div>
        ) : (
          <div className="ns-two">
            {box('SAR 位数', p.bits, (bits) => patch({ bits }), 4, 14, 'bit', true)}
            {box('采样频率', p.fs / 1e6, (fs) => patch({ fs: fs * 1e6 }), 0.001, 100000, 'MHz')}
          </div>
        )}
        {p.shared && (
          <>
            <Field label="数字重构" tip="按目标范围限幅。实际位权用于分离模拟环路与数字输出误差。">
              <Select
                label="数字重构"
                items={[
                  ['nominal', '标称位权'],
                  ['physical', '实际位权 · 诊断'],
                  ['calibrated', '手动校准系数'],
                ]}
                value={p.output}
                change={(output) => patch({ output })}
              />
            </Field>
            {p.output === 'calibrated' && (
              <a href="#calibration" className="plain">
                核对校准系数 <ArrowRight />
              </a>
            )}
            <Toggle
              name="输出舍入为整数码"
              checked={p.quantized}
              change={(quantized) => patch({ quantized })}
            />
            <details className="ns-extra">
              <summary>
                屏蔽阵列误差{p.omit.length ? ' · ' + p.omit.length + ' 项' : ''}
                <ChevronDown />
              </summary>
              <div className="lab-controls">
                {omitKeys.map((k) => (
                  <Toggle
                    key={k}
                    name={'关闭' + omissions[k]}
                    checked={p.omit.includes(k)}
                    change={(v) => patch({ omit: v ? [...p.omit, k] : p.omit.filter((x) => x !== k) })}
                  />
                ))}
                <p className="lab-note">仅在本次闭环模型内生效，保留原阵列和手动系数。切换量化器后重置。</p>
              </div>
            </details>
          </>
        )}
        <div className="ns-two">
          <Field label="过采样率 OSR">
            <Select
              label="过采样率 OSR"
              items={pairs(oversampling, '×')}
              value={p.osr}
              change={(osr) => setScale(p.n, osr)}
            />
          </Field>
          <Field label="分析点数">
            <Select label="分析点数" items={pairs(lengths)} value={p.n} change={(n) => setScale(n, p.osr)} />
          </Field>
        </div>
        {box('输入幅度', p.level, (level) => patch({ level }), -100, 3, 'dBFS')}
        <div className="ns-target">
          <span>
            输入频率 <b>{hz(loopBin(p) * df, 5)}</b>
          </span>
          <span>
            分析带宽 <b>{hz((a.c.fs * 1e6) / (2 * p.osr), 5)}</b>
          </span>
        </div>
        <details className="ns-extra">
          <summary>
            激励与频谱设置 <ChevronDown />
          </summary>
          <div className="lab-controls">
            <Toggle
              name="自动选择相干频点"
              checked={!p.bin}
              change={(v) => patch({ bin: v ? 0 : loopBin(p) })}
            />
            {p.bin > 0 && (
              <>
                <Field label="输入频点" tip="取最接近的带内奇数点，与记录长度互质。">
                  <NumberBox
                    label="输入频点"
                    value={p.bin}
                    min={1}
                    max={maxBin}
                    step={1}
                    unit="Bin"
                    normalize={(v) => nearestBin(v, p.n, p.osr)}
                    change={(v) => patch({ bin: nearestBin(v, p.n, p.osr) })}
                  />
                </Field>
                <Field label="目标输入频率">
                  <NumberBox
                    label="目标输入频率"
                    value={p.bin * df}
                    min={df}
                    max={df * maxBin}
                    unit="Hz"
                    normalize={(v) => nearestBin(v / df, p.n, p.osr) * df}
                    change={(v) => patch({ bin: nearestBin(v / df, p.n, p.osr) })}
                  />
                </Field>
              </>
            )}
            {box('启动丢弃', p.warm, (warm) => patch({ warm }), 0, 65536, '点', true)}
            <Field label="频谱窗">
              <Select
                label="频谱窗"
                items={winTypes.map((k) => [k, windowNames[k]] as const)}
                value={p.win}
                change={(win) => patch({ win })}
              />
            </Field>
            <p className="lab-note">
              取最接近的带内奇数频点。相干单音的整形噪声仍可能有边界泄漏，可换 Hann 窗并增加记录长度复查。
            </p>
          </div>
        </details>
      </Panel>
      {noise && <Noise {...props} />}
      {p.loop !== 'SAR' && (
        <Panel title="反馈通路" icon={<Waypoints />} cls="lab-controls">
          {p.loop === 'Custom' ? (
            <div className="ns-chip">
              <b>自定义 {p.design.zeros.length} 阶 NTF</b>
              <p>使用最近发送的系数副本。</p>
              <a className="plain" href="#ntf">
                设计零极点 <ArrowRight />
              </a>
            </div>
          ) : (
            <>
              {!props.sweep &&
                box(
                  p.loop === 'Hybrid' ? 'EF 增益 G' : '反馈增益 G',
                  p.gain,
                  (gain) => patch({ gain }),
                  0,
                  2,
                )}
              {p.loop === 'Hybrid' && box('CIFF 增益', p.ciGain, (ciGain) => patch({ ciGain }), 0, 2)}
              {!props.sweep &&
                box('泄漏', +(p.leak * 100).toFixed(9), (x) => patch({ leak: x / 100 }), 0, 100, '%')}
              {p.loop === 'Passive' && box('共享系数 α', p.alpha, (alpha) => patch({ alpha }), 0, 1)}
            </>
          )}
          {box('状态限幅', p.limit, (limit) => patch({ limit }), 0, 1e5, '±LSB')}
          <p className="lab-note">0 表示关闭限幅。其余值分别限制 EF 回授量、各积分状态和 CIFF 前馈量。</p>
        </Panel>
      )}
      {!noise && <Noise {...props} />}
    </div>
  )
}
const comparisonNames: [Baseline, string][] = [
  ['sar', '普通 SAR'],
  ['quiet', '关闭随机噪声'],
  ['nominal', '标称位权'],
  ['source', '当前码流'],
]
type View = 'spectrum' | 'transfer' | 'probe' | 'scan'
const views: [View, string][] = [
  ['spectrum', '频谱对照'],
  ['transfer', '环路响应'],
  ['probe', '逐拍回放'],
  ['scan', '参数对照'],
]
export function NsLab({
  add,
  notify,
  noise,
  current,
}: {
  add: (s: Source, destination?: string) => void
  notify: Notify
  noise: boolean
  current: ReturnType<typeof analyze>
}) {
  const [p, set] = useToolState('ns-design', defaultLoop)
  const [sar, setSar] = useToolState<SarConfig>('sar-lab', defaultSar)
  const [view, show] = useState<View>('spectrum')
  const [band, zoom] = useToolState('ns-band', false)
  const [compare, change] = useState<Baseline>(noise ? 'quiet' : 'sar')
  const [overlay, draw] = useState('reference')
  const [result, keep] = useState<{ p: LoopConfig; compare: Baseline; value: Experiment }>()
  const [mobile, open] = useState(false)
  const { run, error, cancel } = useJob()
  const patch = (x: Partial<LoopConfig>) => set((v) => checkLoop({ ...v, ...x }))
  const a = useMemo(() => loopArray(p, sar), [p, sar])
  useEffect(() => {
    const timer = window.setTimeout(
      () =>
        run({ type: 'loop', p, sar, compare }, (e) => {
          if (e.type === 'experiment') keep({ p, compare, value: e.result })
        }),
      45,
    )
    return () => {
      clearTimeout(timer)
      cancel()
    }
  }, [p, sar, compare])
  const value = result?.p === p && result.compare === compare ? result.value : undefined
  const r = value?.run
  const analysis = useMemo(() => {
    if (!value) return
    const { run: r, reference } = value
    const data = analyze(r.source, r.source.params)
    let ref: ReturnType<typeof analyze> | undefined,
      reason = ''
    try {
      ref = reference ? analyze(reference, reference.params) : matchRecord(r, current)
    } catch (e) {
      reason = (e as Error).message
    }
    return { data, ref, reason, theory: loopTheory(p, a.c.bits, data.enbw) }
  }, [value, p, a, current])
  const exportConfig = () => {
    const data = analysis?.data
    save(
      'NS_design.json',
      JSON.stringify(
        {
          kind: 'ADC-Studio-NS',
          version: 1,
          config: p,
          sar: p.shared ? sar : undefined,
          model: {
            weights: a.actual,
            shift: a.shift,
            decay: a.decay,
            lsb_V: a.c.vref / a.M,
            fs_Hz: a.c.fs * 1e6,
            fin_Hz: r?.fin,
            ntf: analysis?.theory.t,
          },
          result:
            data && r
              ? {
                  sndr: data.sndr,
                  sfdr: data.sfdr,
                  enob: data.enob,
                  clips: r.clips,
                  limited: r.limited,
                  rail: r.rail,
                  startup: r.startup,
                  peak: r.peak,
                  rms: r.rms,
                  sqnr: analysis?.theory.sqnr,
                }
              : undefined,
        },
        null,
        2,
      ),
      'application/json',
    )
  }
  const badTiming = a.n * a.c.time > 1000 / a.c.fs && p.shared
  const stats = r && analysis
  const longer = lengths.find((n) => n > p.n)
  const unsafe = r && r.clips + r.limited + r.rail > 0
  const label = comparisonNames.find(([key]) => key === compare)![1]
  const delta = analysis?.ref ? analysis.data.sndr - analysis.ref.sndr : NaN
  const suggestedN = lengths
    .filter((n) => n <= Math.min(current.p.n, current.source.samples.length - current.p.start))
    .at(-1)
  const canAlign =
    suggestedN && current.p.fs >= 1000 && current.p.fs <= 1e11 && current.tones[0].freq < current.p.fs / 4
  const align = () => {
    if (!suggestedN) return
    const osr =
      oversampling
        .filter((k) => k <= Math.max(2, current.p.osr) && current.tones[0].freq < current.p.fs / 2 / k)
        .at(-1) ?? 2
    patch({
      fs: current.p.fs,
      n: suggestedN,
      win: current.p.win,
      osr,
      bin: nearestBin((current.tones[0].freq * suggestedN) / current.p.fs, suggestedN, osr),
    })
  }
  return (
    <div className={'lab sar-lab ns-lab' + (mobile ? ' ns-mobile-options' : '')}>
      <div className="card lab-bar ns-bar" data-manual-view={view}>
        <Seg
          items={views}
          active={view}
          set={(v) => {
            show(v)
            open(false)
          }}
        />
        <div className="lab-actions">
          <button className="plain ns-toggle" onClick={() => open(!mobile)}>
            <SlidersHorizontal />
            {mobile ? '查看结果' : '仿真参数'}
          </button>
          <LoadDesign
            apply={(v) => {
              if (v.sar) setSar(v.sar)
              set(v.config)
              show('spectrum')
              open(false)
              notify('设计已载入，正在重新计算')
            }}
          />
          <button className="plain" onClick={exportConfig} disabled={!r}>
            <Download />
            导出设计
          </button>
          <button className="button primary sm" disabled={!r} onClick={() => r && add(r.source)}>
            送入频谱分析 <ArrowRight />
          </button>
        </div>
      </div>
      <div className="tool-layout">
        <div className="tool-main" aria-busy={!r && !error}>
          {view === 'scan' ? (
            <ScanPanel
              p={p}
              sar={sar}
              noise={noise}
              apply={(x) => {
                set(x)
                show('spectrum')
              }}
            />
          ) : !stats || !r || !analysis ? (
            error ? (
              <div role="alert" className="hint warning">
                <AlertTriangle />
                {error}
              </div>
            ) : (
              <div className="card ns-wait">
                正在计算 {num(p.n)} 个样本的逐拍判决与反馈…
                <progress />
              </div>
            )
          ) : (
            <>
              <Stats
                items={[
                  ['带内 SNDR', metric(analysis.data.sndr), 'dB'],
                  ['有效位数', metric(analysis.data.enob), 'bit'],
                  ['相对' + label, (delta > 0 ? '+' : '') + metric(delta), 'dB'],
                  ['反馈峰值', short(r.peak, 3), 'LSB'],
                ]}
              />
              {p.shared && p.omit.length > 0 && (
                <div className="hint ns-omitted">
                  <span>本次仿真已关闭{p.omit.map((k) => omissions[k]).join('、')}。</span>
                  <button className="plain" onClick={() => patch({ omit: [] })}>
                    恢复阵列误差
                  </button>
                </div>
              )}
              {(unsafe || analysis.data.reason || badTiming || r.startup > 0) && (
                <div className="hint warning" role="status">
                  <AlertTriangle />
                  <div>
                    {analysis.data.reason && (
                      <p>
                        {analysis.data.reason}。请调整频点、窗或点数。
                        {longer && (
                          <button
                            className="plain"
                            onClick={() =>
                              patch({
                                n: longer,
                                bin: p.bin ? nearestBin((p.bin * longer) / p.n, longer, p.osr) : 0,
                              })
                            }
                          >
                            增至 {num(longer)} 点
                          </button>
                        )}
                      </p>
                    )}
                    {badTiming && <p>每次转换的总建立时间已超过采样周期，当前时序不可行。</p>}
                    {unsafe && (
                      <p>
                        比较输入越界 {num(r.clips)} 点，反馈或积分限幅 {num(r.limited)} 点，数字限幅{' '}
                        {num(r.rail)} 点。指标包含削顶影响。
                      </p>
                    )}
                    {r.startup > 0 && <p>丢弃的启动段中另有 {num(r.startup)} 点越界或限幅。</p>}
                  </div>
                </div>
              )}
              {view === 'spectrum' && (
                <>
                  <Spectrum
                    id="loop"
                    a={analysis.data}
                    compare={overlay === 'reference' ? analysis.ref : undefined}
                    reference={overlay === 'theory' ? analysis.theory.expected : undefined}
                    markers={false}
                    floor={false}
                    band={band}
                    notify={notify}
                    depth={180}
                  />
                  <div className="card studio-actions ns-actions">
                    <Toggle name="仅看带内" checked={band} change={zoom} />
                    <Seg
                      small
                      active={overlay}
                      set={draw}
                      items={[
                        ['reference', '对照组'],
                        ['theory', '理论噪声'],
                        ['none', '仅输出'],
                      ]}
                    />
                    {overlay === 'reference' && (
                      <Select label="对照组" items={comparisonNames} value={compare} change={change} />
                    )}
                  </div>
                  {compare === 'source' && (
                    <Panel
                      title="当前码流"
                      icon={<CircuitBoard />}
                      action={
                        <a className="plain" href="#fft">
                          切换数据 <ArrowRight />
                        </a>
                      }
                    >
                      <p className="lab-note">
                        {current.source.alias || current.source.name} · {hz(current.p.fs)} · 主峰{' '}
                        {hz(current.signalHz, 5)} · 从样本 {num(current.p.start)} 开始。
                      </p>
                      {analysis.reason ? (
                        <div className="hint warning" role="alert">
                          {analysis.reason}
                        </div>
                      ) : (
                        <div className="ns-readout">
                          <span>
                            码流电平 <b>{metric(analysis.ref!.tones[0].db)} dBFS</b>
                          </span>
                          <span>
                            仿真电平 <b>{metric(analysis.data.tones[0].db)} dBFS</b>
                          </span>
                        </div>
                      )}
                      <p className="lab-note">
                        对照取与仿真相同点数的单段，使用相同采样率、窗和积分带宽。请核对满量程与输入幅度。该对照不推断实物的内部环路结构。
                      </p>
                      {!p.shared && canAlign && (
                        <button className="button sm" onClick={align}>
                          匹配采样率、点数与相干频点
                        </button>
                      )}
                    </Panel>
                  )}
                  <Panel
                    title={'闭环记录 · ' + architectures.find(([k]) => k === p.loop)![1]}
                    icon={<CircuitBoard />}
                    action={
                      <button className="plain" onClick={() => saveNodes({ p, a, r })}>
                        <Download />
                        完整码流
                      </button>
                    }
                  >
                    <div className="ns-readout">
                      <span>
                        对照 SNDR <b>{metric(analysis.ref?.sndr ?? NaN)} dB</b>
                      </span>
                      <span>
                        白噪声 SQNR <b>{metric(analysis.theory.sqnr)} dB</b>
                      </span>
                      <span>
                        残差 RMS <b>{short(r.rms, 5)} LSB</b>
                      </span>
                      <span>
                        采样噪声 <b>{short(r.sigma, 5)} LSB</b>
                      </span>
                    </div>
                    <p className="lab-note">
                      {a.c.bits} bit · 每周期 {a.n} 次判决 · 输入 Bin {r.bin} · {p.win} 窗 · 丢弃前{' '}
                      {num(p.warm)} 点。对照组为{label}。
                    </p>
                    <div className="hint">
                      <Info />
                      {overlay === 'theory'
                        ? '紫线为白量化误差经线性 NTF 整形的期望谱，已计入窗等效噪声带宽。它不包含物理噪声、非线性失真或数字重构误差。'
                        : p.shared
                          ? '模拟反馈采用共享阵列的实际位权。数字重构' +
                            (p.quantized ? '输出整数码' : '保留小数位') +
                            '，只影响输出。点击逐拍回放可追踪每次转换。'
                          : '独立二进制阵列按理想位权充分建立。切换到共享 SAR，可使用 CDAC 设计器的差分网络、冗余和时序。'}
                    </div>
                    <div className="lab-actions">
                      <button className="button sm" onClick={() => show('probe')}>
                        检查残差 <ArrowRight />
                      </button>
                      <button className="button sm" onClick={() => show('scan')}>
                        {noise ? '逐项关闭误差' : '比较九种架构'} <ArrowRight />
                      </button>
                      <button className="button sm" onClick={() => add(r.source, 'decimate')}>
                        数字抽取 <ArrowRight />
                      </button>
                    </div>
                  </Panel>
                </>
              )}
              {view === 'transfer' && <ResponsePanel p={p} r={r} theory={analysis.theory} />}
              {view === 'probe' && <ProbePanel p={p} r={r} a={a} />}
            </>
          )}
        </div>
        <Controls p={p} a={a} patch={patch} noise={noise} />
      </div>
    </div>
  )
}

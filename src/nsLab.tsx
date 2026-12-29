import { useEffect, useMemo, useState, useRef } from 'react'
import {
  ArrowRight,
  AlertTriangle,
  Download,
  Upload,
  SlidersHorizontal,
  CircuitBoard,
  Info,
} from 'lucide-react'
import { analyze, hz, metric, num, short, type Source } from './dsp'
import { useToolState, Panel, Seg, Stats, Toggle, Select, save, Modal, type Notify } from './ui'
import { Spectrum } from './spectrum'
import { useJob } from './jobs'
import { defaultSar, type SarConfig } from './sarCore'
import { loopControls } from '../_build/adc-view.mjs'
import {
  readLoopDesign,
  matchRecord,
  nativeLoop,
  uiLoop,
  omissions,
  architectures,
  checkLoop,
  defaultLoop,
  lengths,
  loopArray,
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
        {loopControls(nativeLoop(p), a, (v) => patch(uiLoop(v)), noise, false)}
      </div>
    </div>
  )
}

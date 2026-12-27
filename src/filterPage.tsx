import { useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, Download, Filter, Layers, SlidersHorizontal } from 'lucide-react'
import { chosenFrame } from './frames'
import { Plot } from './charts'
import { type Analysis, analyze, dbp, hz, metric, num, sampleTime, short, type Source } from './dsp'
import { actualPlan, firDefault, ratios, type FirPlan, type FirResult } from './fir'
import { useJob } from './jobs'
import { Spectrum } from './spectrum'
import {
  baseName,
  Field,
  Panel,
  saveCSV,
  numericCSV,
  Seg,
  Select,
  Stats,
  useToolState,
  type Notify,
} from './ui'

function originalSNDR(a: Analysis, bw: number) {
  const last = Math.floor(bw / a.df + 1e-9)
  if (a.reason || a.frames !== 1 || a.peak <= a.dcBins + a.radius || a.peak + a.radius > last) return NaN
  let signal = 0,
    rest = 0
  for (let i = a.dcBins + 1; i <= last; i++) {
    if (Math.abs(i - a.peak) <= a.radius) signal += a.power[i]
    else rest += a.power[i]
  }
  return signal > 1e-28 && rest > 1e-28 ? dbp(signal) - dbp(rest) : NaN
}
function Timing({ p, n, fs }: { p: FirPlan; n: number; fs: number }) {
  const delay = ((p.taps - 1) / 2) * (p.factor - 1)
  return (
    <p className="lab-note">
      输入 {num(n)} 点 · {hz(fs)}。{Math.log2(p.factor)} 级半带 FIR 各抽取 2 倍，总群延迟 {num(delay)}{' '}
      个输入周期，约 {short((delay / fs) * 1e6, 5)} µs。
    </p>
  )
}
export function FilterPage({
  a: average,
  notify,
  add,
}: {
  a: Analysis
  notify: Notify
  add: (s: Source, destination?: string) => void
}) {
  const [frame, select] = useState(() => chosenFrame.get(average.p) ?? 0)
  const selected = average.segments[frame]
  const a = useMemo(
    () => (selected ? analyze(average.source, { ...average.p, start: selected.start, frames: 1 }) : average),
    [average, selected],
  )
  const [config, set] = useToolState('fir-plan', firDefault)
  const p = useMemo(() => actualPlan(config, a.p.osr), [config, a.p.osr])
  const [which, show] = useState('output')
  const [out, keep] = useState<{ p: FirPlan; data: FirResult; source: Analysis }>()
  const job = useJob()
  const { n, fs, start } = a.p,
    rate = fs / p.factor,
    bw = (rate * p.pass) / 2
  const spacing = useMemo(() => {
    const t = a.source.times
    let max = 0
    if (t)
      for (let i = start + 1; i < start + n; i++) max = Math.max(max, Math.abs((t[i] - t[i - 1]) * fs - 1))
    return max
  }, [a])
  useEffect(() => {
    job.warn('')
    if (spacing > 0.005) return
    job.run(
      {
        type: 'fir',
        input: {
          p,
          x: a.x.subarray(0, n),
          fs,
          start: sampleTime(a.source, start, fs),
          win: a.p.win,
          fin: a.reason ? NaN : a.tones[0].freq,
          nh: a.p.nh,
          name: selected
            ? (a.source.alias || a.source.name).replace(/\.[^/.]+$/, '') + '_F' + (frame + 1) + '.csv'
            : a.source.name,
        },
      },
      (e) => {
        if (e.type === 'filtered') keep({ p, data: e.result, source: a })
      },
    )
    return job.cancel
  }, [p, a, spacing])
  const r = out?.p === p && out.source === a ? out.data : undefined
  const v = r?.a,
    f = r?.response
  const initial = useMemo(() => originalSNDR(a, bw), [a, bw])
  const patch = (x: Partial<FirPlan>) => set({ ...config, ...x })
  const valid = r && v && f
  const issue =
    spacing > 0.005
      ? '输入时间间隔与采样率不符，最大偏差 ' + short(spacing * 100) + '%。请按固定采样率重新取样。'
      : job.error
  return (
    <div className="lab sar-lab">
      <div className="tool-layout">
        <div className="tool-main">
          {issue ? (
            <div className="hint warning" role="alert">
              <AlertTriangle />
              {issue}
            </div>
          ) : !valid || !r || !v || !f ? (
            <div className="card ns-wait">
              正在滤波…
              <progress />
            </div>
          ) : (
            <>
              <Stats
                items={[
                  ['输出采样率', hz(rate)],
                  ['有效样本', num(v.p.n)],
                  ['抽取前 SNDR', r.inBand && !v.reason ? metric(initial) : '—', 'dB'],
                  ['抽取后 SNDR', r.inBand ? metric(v.sndr) : '—', 'dB'],
                ]}
              />
              {(!r.inBand || v.reason || a.reason) && (
                <div className="hint warning">
                  <AlertTriangle />
                  {a.reason
                    ? '输入段无法测量。' + a.reason + '。已隐藏 SNDR 比较。'
                    : !r.inBand
                      ? '原基波位于通带外或低于输出分辨率。下图仅定位带内峰值，已隐藏 SNDR 比较。'
                      : v.reason}
                </div>
              )}
              <div className="card studio-actions">
                <Seg
                  small
                  active={which}
                  set={show}
                  items={[
                    ['output', '输出频谱'],
                    ['response', '滤波响应'],
                    ['input', '输入频谱'],
                  ]}
                />
                <button className="button sm primary" onClick={() => add(v.source)}>
                  分析抽取结果 <ArrowRight />
                </button>
              </div>
              {which === 'response' ? (
                <Panel title="级联幅频响应" icon={<Filter />}>
                  <Plot
                    lines={[{ y: f.curve, label: '半带 FIR' }]}
                    min={-180}
                    max={5}
                    x0={0}
                    x1={1}
                    xLabel="频率 / 输出采样率"
                    yLabel="幅度 (dB)"
                  />
                  <div className="ns-readout">
                    <span>
                      通带截止 <b>{hz(fs * f.pass)}</b>
                    </span>
                    <span>
                      阻带起点 <b>{hz(fs * f.stop)}</b>
                    </span>
                    <span>
                      通带最大偏差 <b>{+f.ripple.toPrecision(3)} dB</b>
                    </span>
                    <span>
                      阻带峰值 <b>{metric(f.rejection, 1)} dB</b>
                    </span>
                  </div>
                  <p className="lab-note">
                    图示 0 至输出采样率。通带从直流开始，阻带评估覆盖至输入奈奎斯特频率，数值取离散网格极值。
                  </p>
                </Panel>
              ) : (
                <Spectrum
                  a={which === 'input' ? a : v}
                  id="filtered"
                  notify={notify}
                  band={false}
                  markers={false}
                  floor={false}
                  depth={180}
                />
              )}
              <Panel
                title="抽取链"
                icon={<Layers />}
                action={
                  <button
                    className="plain"
                    onClick={() => {
                      saveCSV('FIR_coefficients.csv', [
                        ['tap', 'coefficient'],
                        ...Array.from(f.b, (x, i) => [i, x]),
                      ])
                    }}
                  >
                    <Download />
                    滤波系数
                  </button>
                }
              >
                <div className="scroll-table numeric">
                  <table>
                    <thead>
                      <tr>
                        <th>级</th>
                        <th>输入速率</th>
                        <th>输出速率</th>
                        <th>样本数</th>
                        <th>抽头</th>
                      </tr>
                    </thead>
                    <tbody>
                      {r.counts.map((k, i) => (
                        <tr key={i}>
                          <td>{i + 1}</td>
                          <td>{hz(fs / 2 ** i)}</td>
                          <td>{hz(fs / 2 ** (i + 1))}</td>
                          <td>{num(k)}</td>
                          <td>{p.taps}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="lab-note">
                  各级共用同一组系数。输出时标已补偿群延迟，首点对齐原始样本 {start + r.first}。SNDR 均积分至{' '}
                  {hz(bw)}，输入用 {a.p.win}，输出用 {v.p.win}。记录长度、窗和积分掩码的差异也会影响结果。
                </p>
                {f.rejection > -75 && (
                  <div className="hint warning">
                    阻带峰值为 {metric(f.rejection)} dB，带外噪声可能折叠进通带。可增加抽头数或减小通带比例。
                  </div>
                )}
                <div className="lab-actions">
                  <button
                    className="button sm"
                    onClick={() =>
                      numericCSV(
                        baseName(v.source.name) + '.csv',
                        'time_s,normalized',
                        v.p.n,
                        (i) => v.source.times![i] + ',' + v.x[i],
                      )
                    }
                  >
                    <Download />
                    抽取码流
                  </button>
                  <button className="button sm" onClick={() => add(v.source, 'wave')}>
                    查看输出时域 <ArrowRight />
                  </button>
                </div>
              </Panel>
            </>
          )}
        </div>
        <div className="tool-controls">
          <Panel
            title="数字抽取"
            cls="lab-controls"
            icon={<SlidersHorizontal />}
            reset={() => {
              set(firDefault)
              select(0)
            }}
          >
            <Timing p={p} n={n} fs={fs} />
            {selected && (
              <Field label="抽取输入段" tip="按所选段重新识别基波，抽取前后使用该段的样本。">
                <Select
                  label="抽取输入段"
                  value={frame}
                  change={select}
                  items={average.segments.map(
                    (r) =>
                      [
                        r.index,
                        '第 ' +
                          (r.index + 1) +
                          ' 段 · ' +
                          (r.reason ? '需复核' : metric(r.sndr) + ' dB') +
                          (average.stability.worst === r.index ? ' · 最低' : ''),
                      ] as const,
                  )}
                />
              </Field>
            )}
            <Field label="抽取倍率">
              <Select
                label="抽取倍率"
                items={[
                  [0, '自动 · ' + actualPlan(firDefault, a.p.osr).factor + '×'] as const,
                  ...ratios.map((x) => [x, x + '×'] as const),
                ]}
                value={config.factor}
                change={(factor) => patch({ factor })}
              />
            </Field>
            <Field label="每级抽头数">
              <Select
                label="每级抽头数"
                items={[31, 63, 127, 255]}
                value={p.taps}
                change={(taps) => patch({ taps })}
              />
            </Field>
            <Field label="通带比例" tip="通带截止频率相对输出奈奎斯特频率的比例。缩小通带可增加抗混叠余量。">
              <Select
                label="通带比例"
                items={[0.5, 0.6, 0.7, 0.8, 0.9].map((v) => [v, v * 100 + '%'] as const)}
                value={p.pass}
                change={(pass) => patch({ pass })}
              />
            </Field>
            <div className="ns-target">
              <span>
                输出速率<b>{hz(rate)}</b>
              </span>
              <span>
                积分带宽<b>{hz(bw)}</b>
              </span>
            </div>
            <Field label="记录边界">
              <Seg
                small
                active={p.cyclic ? 'wrap' : 'trim'}
                items={[
                  ['trim', '有效区间'],
                  ['wrap', '周期延拓'],
                ]}
                set={(v) => patch({ cyclic: v === 'wrap' })}
              />
            </Field>
            <p className="lab-note">
              {p.cyclic
                ? '把同一段信号首尾拼接。仅建议用于已验证的相干周期记录，边界跳变会产生泄漏。'
                : '仅保留卷积核完整覆盖的输出，使用七项 Blackman-Harris 窗抑制截断泄漏。'}
            </p>
            <a className="plain" href="#fft">
              设置输入点数与采样率 <ArrowRight />
            </a>
          </Panel>
        </div>
      </div>
    </div>
  )
}

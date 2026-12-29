import { useMemo, useState } from 'react'
import { ArrowRight, Download, Activity, Orbit, ChevronLeft, ChevronRight } from 'lucide-react'
import { clamp, dbp, hz, metric, short, num } from './dsp'
import { Plot } from './charts'
import { NumberBox, Panel, saveCSV, save, IconBtn, Seg } from './ui'
import { loopPower, loopTheory, replay, type LoopConfig, type LoopRun } from './nsLoop'
import { type Network, type SarConfig } from './sarCore'
import { loopScan } from '../_build/adc-view.mjs'
import { useScanDriver } from './loopScan'

type Probe = { p: LoopConfig; r: LoopRun; a: Network }
export function saveNodes({ p, r, a }: Probe) {
  const chunks: BlobPart[] = [
    'n,time_s,output,input_LSB,EF_LSB,CIFF_LSB,DAC_center_LSB,residue_LSB,stored_LSB,s1_LSB,s2_LSB,flags,' +
      a.actual.map((_, i) => 'D' + (i + 1)).join(',') +
      '\r\n',
  ]
  for (let k = 0; k < p.n; k += 1024) {
    let rows = ''
    for (let j = k; j < Math.min(p.n, k + 1024); j++)
      rows +=
        [
          j,
          j / r.source.params.fs,
          r.source.samples[j],
          r.input[j],
          r.ef[j],
          r.ci[j],
          r.dac[j],
          r.residue[j],
          r.stored[j],
          r.firstState[j],
          r.secondState[j],
          r.flags[j],
          ...a.actual.map((_, i) => (r.masks[j] >> i) & 1),
        ].join(',') + '\r\n'
    chunks.push(rows)
  }
  save('loop_state.csv', new Blob(chunks, { type: 'text/csv;charset=utf-8' }))
}
export function ProbePanel({ p, r, a }: Probe) {
  const [idx, pick] = useState(0)
  const i = clamp(idx, 0, p.n - 1),
    n = 96,
    start = clamp(i - 32, 0, p.n - n)
  const peak = useMemo(
    () => r.residue.reduce((k, v, j) => (Math.abs(v) > Math.abs(r.residue[k]) ? j : k), 0),
    [r],
  )
  const fault = r.flags.findIndex((v) => v !== 0)
  const rows = replay(p, a, r, i)
  const view = (a: Float64Array) => a.subarray(start, start + n)
  const vin = r.input[i] + r.ef[i] + r.ci[i]
  const d = ((r.source.samples[i] + 1) * a.M) / 2 - 0.5
  const [signals, set] = useState('residue')
  return (
    <>
      <Panel
        title="内部节点"
        icon={<Activity />}
        action={
          <Seg
            small
            active={signals}
            set={set}
            items={[
              ['residue', '残差与反馈'],
              ['state', '积分状态'],
              ['input', '输入与 DAC'],
            ]}
          />
        }
      >
        <Plot
          lines={
            signals === 'state'
              ? [
                  { label: 's₁', y: view(r.firstState) },
                  { label: 's₂', y: view(r.secondState) },
                ]
              : signals === 'input'
                ? [
                    { label: '采样输入', y: view(r.input) },
                    { label: 'DAC 码中心', y: view(r.dac) },
                  ]
                : [
                    { label: '残差', y: view(r.residue) },
                    { label: 'EF', y: view(r.ef) },
                    { label: 'CIFF', y: view(r.ci) },
                  ]
          }
          x0={start}
          x1={start + n - 1}
          xLabel="样本序号"
          yLabel="LSB"
          integerTicks
          selected={i - start}
          onSelect={(v) => pick(v + start)}
        />
        <div className="lab-actions ns-steps">
          <IconBtn label="前一样本" action={() => pick(i - 1)} disabled={i === 0}>
            <ChevronLeft />
          </IconBtn>
          <NumberBox label="样本序号" min={0} max={p.n - 1} step={1} value={i} change={pick} />
          <IconBtn label="后一样本" action={() => pick(i + 1)} disabled={i === p.n - 1}>
            <ChevronRight />
          </IconBtn>
          <button className="button sm" onClick={() => pick(peak)}>
            最大残差
          </button>
          <button className="button sm" onClick={() => pick(fault)} disabled={fault < 0}>
            首个越界
          </button>
        </div>
        <input
          type="range"
          className="ns-seek scrub"
          style={{ '--pct': (100 * i) / Math.max(1, p.n - 1) + '%' } as React.CSSProperties}
          min={0}
          max={p.n - 1}
          value={i}
          aria-label="浏览样本"
          onChange={(e) => pick(+e.target.value)}
        />
        <div className="ns-flow">
          <div>
            <span>采样 x</span>
            <b>{short(r.input[i], 5)}</b>
          </div>
          <ArrowRight />
          <div>
            <span>比较输入 v</span>
            <b>{short(vin, 5)}</b>
          </div>
          <ArrowRight />
          <div>
            <span>数字码</span>
            <b>{short(d, 5)}</b>
          </div>
          <div className="ns-return">
            <span>EF {short(r.ef[i], 5)}</span>
            <span>CIFF {short(r.ci[i], 5)}</span>
            <span>存储 e {short(r.stored[i], 5)}</span>
          </div>
        </div>
        <p className="lab-note">
          第 {i} 点，时刻 {short((i * 1e6) / r.source.params.fs, 6)} µs。实际 DAC 码中心 {short(r.dac[i], 6)}{' '}
          LSB，残差 {short(r.residue[i], 6)} LSB。存储量取 x + EF − DAC 码中心，再叠加残差噪声。
        </p>
      </Panel>
      <Panel
        title={'逐拍回放 · ' + a.n + ' 次比较'}
        action={
          <button
            className="plain"
            onClick={() =>
              saveCSV('NS_trials.csv', [
                [
                  'sample',
                  'cycle',
                  'trial_LSB',
                  'settled_LSB',
                  'noise_LSB',
                  'threshold_shift_LSB',
                  'margin_LSB',
                  'decision',
                  'retained_LSB',
                ],
                ...rows.map((v, k) => [
                  i,
                  k + 1,
                  v.trial,
                  v.settled,
                  v.noise,
                  a.shift[k],
                  v.margin,
                  v.decision,
                  v.dac,
                ]),
              ])
            }
          >
            <Download />
            导出本次判决
          </button>
        }
      >
        <div className="scroll-table readings trial-list">
          <table>
            <thead>
              <tr>
                {['拍次', '试探', '建立后', '比较噪声', '净差值', '判决', '保留 DAC'].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((v, j) => (
                <tr key={j}>
                  <td>D{j + 1}</td>
                  <td data-label="试探">{short(v.trial, 4)}</td>
                  <td data-label="建立后">{short(v.settled, 4)}</td>
                  <td data-label="比较噪声">{metric(v.noise, 5)}</td>
                  <td data-label="净差值" className={v.decision ? 'sar-good' : ''}>
                    {short(v.margin, 5)}
                  </td>
                  <td data-end="判决">
                    <b>{v.decision}</b>
                  </td>
                  <td data-label="保留 DAC">{short(v.dac, 4)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="lab-note">
          单位为目标 LSB。净差值为 v + 失调 + 本拍噪声 − 建立后电压 − 门限偏移。最后的保留值加上半个目标 LSB
          得到反馈用 DAC 码中心。
        </p>
      </Panel>
    </>
  )
}
function polynomial(values: number[]) {
  return values.reduce(
    (s, v, k) =>
      k === 0
        ? '1'
        : Math.abs(v) < 1e-12
          ? s
          : s + (v < 0 ? ' − ' : ' + ') + short(Math.abs(v), 7) + ['', ' z⁻¹', ' z⁻²', ' z⁻³'][k],
    '',
  )
}
export function ResponsePanel({
  p,
  r,
  theory,
}: {
  p: LoopConfig
  r: LoopRun
  theory: ReturnType<typeof loopTheory>
}) {
  const { t } = theory
  const exponent = Math.log10(0.5)
  const mag = Float64Array.from({ length: 1025 }, (_, k) =>
    Math.max(-180, dbp(loopPower(t, 10 ** (-5 + ((exponent + 5) * k) / 1024)))),
  )
  const { a, ciGain, ciOrder } = t
  return (
    <>
      <Panel
        title="线性化 NTF"
        icon={<Orbit />}
        action={
          <button
            className="plain"
            onClick={() =>
              saveCSV('NS_transfer.csv', [
                ['frequency_Hz', 'NTF_power', 'expected_dBFS_bin'],
                ...Array.from(theory.expected, (v, k) => [
                  (r.source.params.fs * k) / p.n,
                  loopPower(t, k / p.n),
                  v,
                ]),
              ])
            }
          >
            <Download />
            响应 CSV
          </button>
        }
      >
        <div className="transfer">
          <b>NTF(z) =</b>
          <div>
            <span>{polynomial(t.numerator)}</span>
            <span>{polynomial(t.denominator)}</span>
          </div>
        </div>
        <Plot
          lines={[{ label: '|NTF|', y: mag }]}
          x0={-5}
          x1={exponent}
          xLabel="f / fs（对数）"
          yLabel="幅度 (dB)"
          log
        />
        <div className="ns-readout">
          <span>
            最大 |NTF| <b>{short(theory.peak, 4)}</b>
          </span>
          <span>
            最大极点模 <b>{short(t.poles, 4)}</b>
          </span>
          <span>
            带内噪声 <b>{theory.noise.toPrecision(4)} LSB</b>
          </span>
          <span>
            理论 SQNR <b>{metric(theory.sqnr)} dB</b>
          </span>
        </div>
        <p className="lab-note">
          输入 {p.level} dBFS，积分至 {hz(r.source.params.fs / 2 / p.osr)}
          。只按独立白量化误差估算，未计入电容失配、噪声、限幅或闲置音。极点位置不能单独判断非线性稳定性。
        </p>
      </Panel>
      <Panel title="一个采样周期">
        <div className="card-text">
          <p>
            <b>1　采样与反馈</b>　u = x + EF，v = u + CIFF。x 含采样噪声和抖动，v 是本次逐拍比较的输入。
          </p>
          <p>
            <b>2　判决与残差</b>　模拟输出 y 取保留的实际位权之和加 0.5 LSB。残差 r = v − y。存储量 e = u − y
            + 残差噪声。数字校正仅作用于输出。
          </p>
          {t.B.length > 1 && (
            <p>
              <b>误差反馈</b>　EF = (1 − B / A) e。B = {polynomial(t.B)}，A = {polynomial(t.A)}
              。差分方程只读取过去的状态。
            </p>
          )}
          {ciOrder > 0 && (
            <p>
              <b>积分前馈</b>　s₁[n+1] = {short(a, 6)} s₁[n] + e[n]。
              {ciOrder === 1
                ? 'CIFF = ' + short(ciGain, 6) + ' s₁。'
                : 's₂[n+1] = ' +
                  short(a, 6) +
                  ' s₂[n] + s₁[n]。CIFF = ' +
                  short(2 * ciGain, 6) +
                  ' s₁ + ' +
                  short(ciGain ** 2, 6) +
                  ' s₂。'}
            </p>
          )}
          <p>
            <b>3　验证</b>　丢弃 {num(p.warm)} 点，保留 {num(p.n)}{' '}
            点。噪声序列按来源分开，使用同一个种子可重放每一拍。
          </p>
        </div>
      </Panel>
    </>
  )
}

export function ScanPanel({
  p,
  sar,
  apply,
  noise,
}: {
  p: LoopConfig
  sar: SarConfig
  apply: (p: LoopConfig) => void
  noise: boolean
}) {
  return loopScan(useScanDriver(p, sar, apply), noise)
}

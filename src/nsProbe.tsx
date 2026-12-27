import { useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  Download,
  Activity,
  GitCompareArrows,
  Orbit,
  Play,
  Square,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react'
import { clamp, dbp, hz, metric, short, num } from './dsp'
import { Plot } from './charts'
import { NumberBox, Panel, Select, saveCSV, save, IconBtn, Seg } from './ui'
import {
  loopPower,
  loopTheory,
  replay,
  scanPoints,
  type LoopConfig,
  type LoopRun,
  type ScanMode,
  type ScanRow,
} from './nsLoop'
import { type Network, type SarConfig } from './sarCore'
import { useJob } from './jobs'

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

const modes: [ScanMode, string][] = [
  ['architecture', '架构对照'],
  ['ablation', '逐项关闭误差'],
  ['repeat', '噪声重复试验'],
  ['level', '输入幅度'],
  ['osr', '过采样率'],
  ['gain', '反馈增益'],
]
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
  const [mode, set] = useState<ScanMode>(noise ? 'ablation' : 'architecture')
  const [rows, collect] = useState<ScanRow[]>([])
  const job = useJob()
  const cases = scanPoints(p, mode)
  useEffect(() => {
    job.cancel()
    collect([])
    job.warn('')
  }, [p, sar, mode])
  const best = rows.reduce((k, r, i) => (!r.error && (k < 0 || r.sndr! > rows[k].sndr!) ? i : k), -1)
  const accepted = rows.flatMap((r) => (r.error ? [] : [r.sndr!]))
  const mean = accepted.reduce((s, v) => s + v, 0) / accepted.length
  const sd =
    accepted.length < 2
      ? NaN
      : Math.sqrt(accepted.reduce((s, v) => s + (v - mean) ** 2, 0) / (accepted.length - 1))
  const delta = (v: ScanRow) => (v.error || rows[0].error ? NaN : v.sndr! - rows[0].sndr!)
  const start = () => {
    collect([])
    job.run({ type: 'loop-scan', p, sar, mode }, (m) => {
      if (m.type === 'scan-row') collect((x) => [...x, m.row])
    })
  }
  const noGain = mode === 'gain' && (p.loop === 'SAR' || p.loop === 'Custom')
  return (
    <Panel
      title="同条件扫描"
      icon={<GitCompareArrows />}
      cls="ns-scan"
      action={
        <button
          className="plain"
          disabled={!rows.length}
          onClick={() =>
            saveCSV('NS_scan.csv', [
              [
                'case',
                'fin_Hz',
                'SNDR_dB',
                'ENOB_bit',
                'SFDR_dBc',
                'peak_LSB',
                'overload',
                'limited',
                'digital_rail',
                'issue',
                'seed',
                'delta_first_dB',
                'input_bin',
              ],
              ...rows.map((v, i) =>
                [
                  v.name,
                  v.fin,
                  v.sndr,
                  v.enob,
                  v.sfdr,
                  v.peak,
                  v.clips,
                  v.limited,
                  v.rail,
                  v.error,
                  cases[i].p.seed,
                  delta(v),
                  v.bin,
                ].map((x) => (typeof x === 'number' && !Number.isFinite(x) ? '' : x)),
              ),
            ])
          }
        >
          <Download />
          扫描 CSV
        </button>
      }
    >
      <div className="lab-actions">
        <Select label="扫描项目" items={modes} value={mode} change={set} />
        {job.busy ? (
          <button className="button sm" onClick={job.cancel}>
            <Square />
            停止扫描
          </button>
        ) : (
          <button className="button sm primary" disabled={noGain} onClick={start}>
            <Play />
            开始扫描
          </button>
        )}
        <span className="lab-note">
          {rows.length} / {cases.length} 组
        </span>
      </div>
      {job.busy && <progress max={cases.length} value={rows.length} />}
      {job.error && (
        <p role="alert" className="error-text">
          {job.error}
        </p>
      )}
      <p className="lab-note">
        {noGain
          ? '当前结构没有可扫的反馈增益。'
          : mode === 'osr'
            ? '每组按窗宽重选相干频点，通常在带宽的 36% 附近。表中列出实际输入频率和频点。'
            : mode === 'ablation'
              ? '每次只关闭一个误差源，保留重构系数。各行差值相对第一行，不能直接相加。'
              : mode === 'repeat'
                ? '固定阵列，仅改变噪声种子。对有效 SNDR 的分贝数值计算均值和样本标准差。'
                : '固定阵列、相干频点与随机种子。'}{' '}
        越界、限幅和无效点不参与统计。更改配置或切换视图会清除记录。
      </p>
      {mode === 'repeat' && rows.length > 0 ? (
        <div className="ns-readout">
          <span>
            有效数
            <b>
              {accepted.length} / {rows.length}
            </b>
          </span>
          <span>
            均值<b>{metric(mean, 3)} dB</b>
          </span>
          <span>
            标准差<b>{metric(sd, 3)} dB</b>
          </span>
          <span>
            最低值<b>{metric(Math.min(...accepted), 3)} dB</b>
          </span>
        </div>
      ) : (
        best >= 0 && (
          <div className="hint">
            <b>已完成组中最高</b> {rows[best].name} · {metric(rows[best].sndr!)} dB
          </div>
        )
      )}
      {!!rows.length && (
        <div className="scroll-table readings scan-list">
          <table>
            <thead>
              <tr>
                {[
                  '工况',
                  'SNDR (dB)',
                  mode === 'ablation' ? '差值 dB' : 'ENOB',
                  '峰值 LSB',
                  '状态',
                  '操作',
                ].map((x) => (
                  <th key={x}>{x}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((v, j) => (
                <tr key={j}>
                  <td>
                    {v.name}
                    {mode === 'osr' && v.bin !== undefined && (
                      <div className="lab-note">
                        {hz(v.fin, 6)} · Bin {v.bin}
                      </div>
                    )}
                  </td>
                  <td data-label="SNDR (dB)">
                    <div className={'ns-score' + (best === j ? ' best' : '')}>
                      <div
                        style={{ width: clamp((Number.isFinite(v.sndr) ? v.sndr! : 0) / 1.6, 0, 100) + '%' }}
                      />
                      <b>{metric(v.sndr!)}</b>
                    </div>
                  </td>
                  <td data-label={mode === 'ablation' ? '差值 dB' : 'ENOB'}>
                    {mode === 'ablation' ? metric(delta(v), 3) : metric(v.enob!)}
                  </td>
                  <td data-label="峰值 LSB">{short(v.peak!)}</td>
                  <td data-grade="" className={v.error ? 'sar-bad' : 'sar-good'} title={v.error}>
                    {v.error ? (v.sndr === undefined ? '未计算' : v.error) : '有效'}
                  </td>
                  <td data-end="">
                    <button
                      className="plain"
                      disabled={v.sndr === undefined || job.busy}
                      onClick={() => apply(cases[j].p)}
                    >
                      载入
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows
        .filter((v) => v.sndr === undefined)
        .map((v) => (
          <p className="lab-note" key={v.name}>
            {v.name}　{v.error}
          </p>
        ))}
    </Panel>
  )
}

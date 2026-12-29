import { budgetPage as Budget, powerPage as Power } from '../_build/adc-view.mjs'
import { useEffect, useState, useMemo } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Binary,
  CircuitBoard,
  Copy,
  Crosshair,
  Download,
  Info,
  Pause,
  Play,
  SlidersHorizontal,
} from 'lucide-react'
import { hz, metric, short, num, type Analysis, analyze, type Source } from './dsp'
import { coherent, sar, capArray, cdacStream, centroid, switchTrace, type CapModel } from './models'
import { Plot, minMax, colors } from './charts'
import {
  useToolState,
  Field,
  NumberBox,
  Panel,
  Stats,
  Range,
  Seg,
  Select,
  saveCSV,
  save,
  type Notify,
} from './ui'

type Props = { id: string; a: Analysis; notify: Notify }
type ToolProps = Omit<Props, 'id'>
const countOptions = [
  64, 128, 256, 512, 1024, 2048, 4096, 8192, 16384, 32768, 65536, 131072, 262144, 524288, 1048576,
]
function downloadBtn(what: string, click: () => void) {
  return (
    <button className="plain" onClick={click}>
      <Download />
      {what}
    </button>
  )
}

export function DesignTools({ id, a, notify, add }: Props & { add: (s: Source) => void }) {
  if (id === 'sampling') return <Sampling a={a} notify={notify} />
  if (id === 'budget') return <Budget />
  if (id === 'cdac') return <CDAC add={add} />
  if (id === 'sar') return <Successive />
  return <Power />
}
function Sampling({ a, notify }: ToolProps) {
  const [fs, f] = useToolState('co-fs', a.p.fs),
    [n, size] = useToolState('co-n', a.p.n),
    [target, v] = useToolState('co-input', a.tones[0].freq)
  const { m, fin, time, df, neighbors } = coherent(fs, n, target)
  const points = Math.min(n, Math.max(32, Math.min(1024, Math.ceil((4 * fs) / Math.max(fin, target)))))
  const signal = (freq: number) =>
    Array.from({ length: points }, (_, i) => Math.sin((i * 2 * Math.PI * freq) / fs))
  const copy = async (freq: number) => {
    try {
      await navigator.clipboard.writeText(String(+freq.toPrecision(14)))
      notify('频率已复制，单位 Hz')
    } catch {
      save('frequency_Hz.txt', String(freq))
      notify('无法访问剪贴板，已生成频率文件')
    }
  }
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['推荐输入频率', short(fin / 1e3, 5), 'kHz'],
            ['互质周期数 M', num(m)],
            ['频率分辨率', hz(df)],
            ['分析时长', short(time * 1e3, 5), 'ms'],
          ]}
        />
        {target >= fs / 2 && (
          <div className="hint warning">
            <AlertTriangle />
            目标频率超出第一奈奎斯特区，已选择低于 Fs/2 的最近频点。
          </div>
        )}
        <Panel
          title="相干采样设置"
          icon={<Crosshair />}
          action={downloadBtn('下载参数', () =>
            saveCSV('coherent.csv', [
              ['fs_Hz', 'N', 'm', 'fin_Hz', 'duration_s', 'step_s'],
              [fs, n, m, fin, time, 1 / fs],
            ]),
          )}
        >
          <div className="formula">
            <span>fᵢₙ = fₛ × M / N</span>
            <b>{short(fin, 8)} Hz</b>
            <button className="button sm" onClick={() => copy(fin)}>
              <Copy />
              复制
            </button>
          </div>
          <p className="card-text" style={{ margin: '14px 0' }}>
            按周期数 M 与采样点数 N 的最大公约数为 1 筛选相干频点。仿真稳定后保留 {num(n)}{' '}
            个等间隔样本，采样周期为 {short(1e9 / fs, 6)} ns，不重复记录终点。启动时间另计。
          </p>
          <div className="scroll-table tabular coherent">
            <table>
              <thead>
                <tr>
                  <th>M</th>
                  <th>输入频率 (Hz)</th>
                  <th>偏差 (Hz)</th>
                  <th>操作</th>
                </tr>
              </thead>
              <tbody>
                {neighbors.map((k) => (
                  <tr key={k} className={k === m ? 'selected-row' : ''}>
                    <td>{k}</td>
                    <td>{short((fs * k) / n, 7)}</td>
                    <td>{short((fs * k) / n - target, 4)}</td>
                    <td>
                      <button onClick={() => copy((fs * k) / n)}>复制</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="采样点预览">
          <Plot
            lines={[
              { label: '推荐频率', y: signal(fin) },
              { label: '目标频率', y: signal(target), color: colors[3] },
            ]}
            points
            xLabel="样本序号"
            yLabel="归一化幅度"
          />
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel
          title="输入参数"
          icon={<SlidersHorizontal />}
          reset={() => {
            f(a.p.fs)
            size(a.p.n)
            v(a.tones[0].freq)
          }}
        >
          <Field label="采样频率">
            <NumberBox
              label="采样频率"
              value={fs / 1e6}
              unit="MHz"
              min={1e-9}
              max={1e8}
              change={(x) => f(x * 1e6)}
            />
          </Field>
          <Field label="采样点数 N">
            <Select
              label="采样点数"
              value={n}
              items={Array.from(new Set([...countOptions, n, a.p.n]))
                .sort((a, b) => a - b)
                .map((n) => [n, num(n)] as [number, string])}
              change={size}
            />
          </Field>
          <Field label="目标输入频率">
            <NumberBox
              label="目标输入频率"
              min={0}
              unit="kHz"
              value={+(target / 1e3).toPrecision(10)}
              change={(x) => v(x * 1e3)}
            />
          </Field>
          <div className="hint">
            <Info />
            点击右上角恢复按钮可读取当前频谱参数。计算结果不会改变原数据的采样率。
          </div>
        </Panel>
      </div>
    </div>
  )
}

function LayoutGrid({ bits }: { bits: number }) {
  const { grid, rows, cols } = useMemo(() => centroid(bits), [bits])
  const [focus, pick] = useState('')
  return (
    <>
      <div className="inline-actions">
        <div className="small-note">
          {rows} × {cols} 半单位阵列 · 每格 Cu / 2
        </div>
        {downloadBtn('导出坐标', () =>
          saveCSV('cdac_layout.csv', [
            ['row', 'column', 'group', 'unit_ratio'],
            ...grid.map((g, k) => [Math.floor(k / cols), k % cols, g, 0.5]),
          ]),
        )}
      </div>
      <div className="layout-keys">
        {Array.from(new Set(grid))
          .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
          .map((g) => (
            <button
              key={g}
              className={focus === g ? 'active' : ''}
              onClick={() => pick(focus === g ? '' : g)}
            >
              {g}
            </button>
          ))}
      </div>
      <svg
        className="layout-svg"
        role="img"
        aria-label="二进制阵列半单位共心排列"
        viewBox={`0 0 ${cols * 20} ${rows * 20}`}
      >
        {grid.map((g, i) => {
          const color = g === 'D' ? '#c1cbd6' : colors[+g.slice(1) % colors.length]
          return (
            <g
              key={i}
              opacity={!focus || focus === g ? 1 : 0.12}
              transform={`translate(${(i % cols) * 20} ${Math.floor(i / cols) * 20})`}
            >
              <rect width="19" height="19" rx="2" fill={color} />
              {cols < 48 && (
                <text fill="white" x="9.5" y="12" textAnchor="middle" fontSize={7}>
                  {g}
                </text>
              )}
            </g>
          )
        })}
      </svg>
      <p className="small-note">
        每个名义单位拆为一对中心对称的半单位，D
        为补偿电容。点击位号高亮该组。该图只给出位置候选，尚未考虑布线、外圈 dummy、寄生或工艺规则。
      </p>
    </>
  )
}
function CDAC({ add }: { add: (s: Source) => void }) {
  const init = {
    bits: 8,
    cu: 2,
    sigma: 0.5,
    parasitic: 0,
    seed: 11,
    label: 'B3',
    percent: 0,
    t: 'binary' as CapModel,
  }
  const [p, set] = useToolState('cdac', init),
    [tab, view] = useToolState('cdac-tab', 'INL')
  const a = useMemo(() => capArray(p.bits, p.cu, p.sigma, p.parasitic, p.t, p.seed, p), [p])
  const stream = useMemo(() => cdacStream(a.transfer, p.bits), [a, p.bits])
  const dynamic = useMemo(() => analyze(stream, stream.params), [stream])
  const [layout, place] = useState(false)
  const perturb = (label: string) => {
    if (label !== p.label) set({ ...p, label, percent: 0 })
  }
  const peak = (arr: Float64Array) => Math.max(...minMax(arr).map(Math.abs))
  const chart = tab === 'INL' ? a.inl : tab === 'DNL' ? a.dnl : a.transfer
  const names: [CapModel, string][] = [
    ['binary', '二进制加权'],
    ['split', '桥接分裂阵列'],
    ['thermo', '高位温度计分段'],
  ]
  const [mc, runs] = useState<{ p: typeof p; inl: number[]; dnl: number[] }>()
  const run = () => {
    const inl: number[] = [],
      dnl: number[] = []
    for (let i = 0; i < 64; i++) {
      const c = capArray(p.bits, p.cu, p.sigma, p.parasitic, p.t, p.seed + i, p)
      inl.push(peak(c.inl))
      dnl.push(peak(c.dnl))
    }
    runs({ p, inl, dnl })
  }
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['物理电容总和', short(a.sum / 1000, 4), 'pF'],
            ['顶板等效电容', short(a.total / 1000, 4), 'pF'],
            ['峰值 INL', short(peak(a.inl), 4), 'LSB'],
            ['峰值 DNL', short(peak(a.dnl), 4), 'LSB'],
          ]}
        />
        <Panel
          title="电容权重"
          icon={<CircuitBoard />}
          action={downloadBtn('Spectre 网表', () => save('adc_cdac.scs', a.net))}
        >
          <div className="cap-scroll">
            <div className="cap-net" style={{ minWidth: a.parts.length * 55 }}>
              {a.parts
                .slice()
                .reverse()
                .map(({ label, C, node }) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => perturb(label)}
                    aria-pressed={p.label === label}
                    className={'cap cap-' + node}
                    title={'调整 ' + label + ' · ' + short(C, 5) + ' fF'}
                  >
                    <svg viewBox="0 0 44 70" fill="none" stroke="currentColor" strokeWidth="2">
                      <path d="M22 0V30M7 30H37M7 37H37M22 37V66" />
                      <circle cx="22" cy="2" r="2" fill="currentColor" />
                      <circle cx="22" cy="66" r="3" fill="white" />
                    </svg>
                    <b>{label}</b>
                    <small>{short(C, 2)}</small>
                  </button>
                ))}
            </div>
          </div>
          <p className="small-note">
            电容单位 fF · 端点归一化，示意图仅展示权重。补偿电容 {metric(a.dmy, 3)} fF。
            {a.bridge > 0 ? '绿色为低位子阵列，两侧通过 ' + metric(a.bridge, 3) + ' fF 的桥接电容相连。' : ''}
            {p.t === 'thermo' ? 'T 表示温度计码支路。' : ''}
          </p>
        </Panel>
        <Panel
          title="单音逐次转换"
          action={
            <button className="plain" onClick={() => add(stream)}>
              送入频谱分析
              <ArrowRight />
            </button>
          }
        >
          <div className="inline-actions cdac-metrics">
            <span>
              SNDR <b>{metric(dynamic.sndr)} dB</b>
            </span>
            <span>
              SFDR <b>{metric(dynamic.sfdr)} dBc</b>
            </span>
            <span>
              ENOB <b>{metric(dynamic.enob)} bit</b>
            </span>
          </div>
          <p className="small-note">
            用当前失配后的电容权重进行逐位试探。采样率 10 MHz，正弦峰值 0.96 FS，8,192 点相干采样。仅评估静态
            DAC 误差与量化误差。
          </p>
        </Panel>
        <Panel
          title="静态特性"
          action={
            <Seg
              active={tab}
              set={view}
              items={[
                ['INL', 'INL'],
                ['DNL', 'DNL'],
                ['transfer', '传输曲线'],
              ]}
            />
          }
        >
          <Plot
            lines={[{ y: chart, label: tab === 'transfer' ? '输出 / Vref' : tab }]}
            bars={tab === 'DNL'}
            xLabel="输入码"
            yLabel={tab === 'transfer' ? '归一化输出' : '误差 (LSB)'}
          />
        </Panel>
        {p.t === 'binary' && (
          <Panel
            title="共心排布候选"
            action={
              <button className="button sm" onClick={() => place(!layout)}>
                {layout ? '收起阵列' : '生成排布'}
              </button>
            }
          >
            {layout ? (
              <LayoutGrid key={p.bits} bits={p.bits} />
            ) : (
              <p className="small-note">根据名义二进制位权生成中心对称的半单位矩阵，可查看分组并导出坐标。</p>
            )}
          </Panel>
        )}
        {mc?.p === p && (
          <Panel
            title="64 次失配实验"
            action={downloadBtn('结果', () =>
              saveCSV('mismatch.csv', [
                ['seed', 'peakINL', 'peakDNL'],
                ...mc.inl.map((x, i) => [p.seed + i, x, mc.dnl[i]]),
              ]),
            )}
          >
            <Plot
              xLabel="试验序号"
              x0={1}
              x1={64}
              yLabel="绝对峰值 (LSB)"
              lines={[
                { y: mc.inl, label: 'INL' },
                { y: mc.dnl, label: 'DNL' },
              ]}
              points
            />
          </Panel>
        )}
      </div>
      <div className="tool-controls">
        <Panel title="阵列参数" icon={<SlidersHorizontal />} reset={() => set(init)}>
          <Field label="结构">
            <Select
              label="阵列结构"
              items={names}
              value={p.t}
              change={(t) => set({ ...p, t, label: 'B0', percent: 0 })}
            />
          </Field>
          <Range
            label="分辨率"
            min={4}
            max={12}
            unit="bit"
            value={p.bits}
            change={(bits) => set({ ...p, bits, label: 'B0', percent: 0 })}
          />
          <Field label="单位电容 Cu">
            <NumberBox
              label="单位电容"
              value={p.cu}
              unit="fF"
              min={0.01}
              max={1e5}
              change={(cu) => set({ ...p, cu })}
            />
          </Field>
          <Range
            label="单位失配 σ"
            min={0}
            max={5}
            step={0.05}
            value={p.sigma}
            unit="%"
            change={(sigma) => set({ ...p, sigma })}
          />
          <Field label="各顶板寄生">
            <NumberBox
              label="顶板寄生"
              value={p.parasitic}
              min={0}
              max={1e6}
              unit="fF"
              change={(parasitic) => set({ ...p, parasitic })}
            />
          </Field>
          <Field label="随机种子">
            <NumberBox
              label="随机种子"
              value={p.seed}
              min={1}
              max={1e6}
              step={1}
              change={(seed) => set({ ...p, seed })}
            />
          </Field>
          <Field label="指定支路">
            <Select label="指定支路" items={a.parts.map((k) => k.label)} value={p.label} change={perturb} />
          </Field>
          <Range
            label={p.label + ' 额外偏差'}
            min={-10}
            max={10}
            step={0.05}
            value={p.percent}
            unit="%"
            change={(percent) => set({ ...p, percent })}
          />
          <button className="button full-btn primary" onClick={run}>
            <Play />
            运行 64 次 Monte Carlo
          </button>
          <p className="small-note">
            采用独立高斯失配模型，支路误差标准差随单位电容数的平方根增长。输出为静态 DAC
            误差，不含开关、建立或动态参考噪声。
          </p>
        </Panel>
      </div>
    </div>
  )
}

function Successive() {
  const [bits, setBits] = useToolState('sar-bit', 8),
    [v, value] = useToolState('sar-v', 0.673),
    [ref, reference] = useToolState('sar-ref', 1),
    [current, select] = useState(1),
    [auto, play] = useState(false)
  const list = sar(bits, v),
    item = list[current - 1]
  const format = (u: number) => u.toString(2).padStart(bits, '0')
  useEffect(() => {
    if (!auto) return
    if (current >= bits) {
      play(false)
      return
    }
    const t = setTimeout(() => select(current + 1), 800)
    return () => clearTimeout(t)
  }, [current, auto, bits])
  const manual = (v: number) => {
    play(false)
    select(v)
  }
  const [method, methodSet] = useToolState('sar-method', 'mcs'),
    [cu, setCu] = useToolState('sar-cu', 2)
  const mcs = switchTrace(bits, v, ref, cu, true),
    mono = switchTrace(bits, v, ref, cu, false)
  const run = method === 'mcs' ? mcs : mono
  const levels = list.slice(0, current).map((o) => o.dac * ref)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['输入电平', short(v * ref, 5), 'V'],
            ['试探电平', short(item.dac * ref, 5), 'V'],
            ['比较器判决', item.keep ? '1 · 保留' : '0 · 清零'],
            ['当前码字', item.code.toString()],
          ]}
        />
        <Panel title={'第 ' + current + ' / ' + bits + ' 次比较'} icon={<Binary />}>
          <div className="register">
            {format(item.code)
              .split('')
              .map((d, i) => (
                <button
                  key={i}
                  onClick={() => manual(i + 1)}
                  className={i + 1 === current ? 'selected' : i >= current ? 'unknown' : ''}
                >
                  <small>B{bits - 1 - i}</small>
                  {i >= current ? '·' : d}
                </button>
              ))}
          </div>
          <div className="inline-actions">
            <button className="button sm" disabled={current === 1} onClick={() => manual(current - 1)}>
              <ArrowLeft />
              上一步
            </button>
            <button
              className="button primary sm"
              onClick={() => {
                if (current === bits) select(1)
                play(!auto)
              }}
            >
              {auto ? <Pause /> : <Play />}
              {auto ? '暂停' : current === bits ? '重新演示' : '自动演示'}
            </button>
            <button className="button sm" disabled={current === bits} onClick={() => manual(current + 1)}>
              下一步
              <ArrowRight />
            </button>
          </div>
          <div style={{ marginTop: 24 }}>
            <Plot
              lines={[
                { y: Array(bits).fill(v * ref), label: '输入', color: colors[1] },
                {
                  y: Array.from({ length: bits }, (_, i) => levels[Math.min(i, current - 1)]),
                  label: '试探电平（保持当前值）',
                  color: colors[0],
                },
              ]}
              yLabel="电压 (V)"
              xLabel="比较序号"
              x0={1}
              x1={bits}
              min={0}
              max={ref}
              step
              points
            />
          </div>
        </Panel>
        <Panel
          title="差分顶板切换"
          action={
            <Seg
              small
              active={method}
              set={methodSet}
              items={[
                ['mcs', 'VCM / MCS'],
                ['mono', '单调下降'],
              ]}
            />
          }
        >
          <Plot
            lines={[
              { label: '正端顶板', y: run.map((x) => x.vp) },
              { label: '负端顶板', y: run.map((x) => x.vn) },
              { label: '共模', y: run.map((x) => (x.vp + x.vn) / 2) },
            ]}
            x0={1}
            x1={bits}
            xLabel="比较序号"
            yLabel="电压 (V)"
            points
          />
          <div className="inline-actions cdac-metrics">
            <span>
              MCS 净供能 <b>{short(mcs.at(-1)!.work, 3)} fJ</b>
            </span>
            <span>
              单调下降净供能 <b>{short(mono.at(-1)!.work, 3)} fJ</b>
            </span>
          </div>
          <p className="small-note">
            使用等效差分输入 Vp = VIN，Vn = Vref − VIN。每侧总电容为 2^(N−1) Cu，首拍直接比较。MCS
            底板初始置于 Vref / 2，单调方案初始置于 Vref。按理想电源 ΣVΔQ
            计算本次转换的净供能，含共模回馈，不计采样、复位及驱动开销。
          </p>
        </Panel>
        <Panel title="逐位判决记录">
          <div className="scroll-table tabular numeric">
            <table>
              <thead>
                <tr>
                  <th>位</th>
                  <th>试探码</th>
                  <th>VIN − VDAC (V)</th>
                  <th>结果码</th>
                </tr>
              </thead>
              <tbody>
                {list.slice(0, current).map((o, i) => (
                  <tr key={i} className={i === current - 1 ? 'selected-row' : ''}>
                    <td>B{bits - 1 - i}</td>
                    <td>{format(o.trial)}</td>
                    <td>{metric(o.error * ref, 6)}</td>
                    <td>{format(o.code)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel
          title="逐次逼近"
          icon={<SlidersHorizontal />}
          reset={() => {
            setBits(8)
            value(0.673)
            reference(1)
            manual(1)
            methodSet('mcs')
            setCu(2)
          }}
        >
          <Range
            label="分辨率"
            min={3}
            max={12}
            value={bits}
            unit="bit"
            change={(k) => {
              manual(1)
              setBits(k)
            }}
          />
          <Range
            label="输入 / Vref"
            min={0}
            max={1}
            step={0.001}
            value={v}
            change={(x) => {
              manual(1)
              value(x)
            }}
          />
          <Field label="参考电压">
            <NumberBox label="参考电压" value={ref} min={0.01} max={50} unit="V" change={reference} />
          </Field>
          <Field label="切换阵列 Cu">
            <NumberBox label="切换阵列 Cu" value={cu} min={0.001} max={100000} unit="fF" change={setCu} />
          </Field>
          <div className="hint">
            <Info />
            理想单端 SAR，先试探最高位。VIN ≥ VDAC 时保留该位，否则清零。点击位寄存器可直接查看一次比较。
          </div>
        </Panel>
      </div>
    </div>
  )
}

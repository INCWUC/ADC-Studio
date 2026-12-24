import { useEffect, useState, useMemo } from 'react'
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Binary,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  CircuitBoard,
  Copy,
  Crosshair,
  Download,
  Gauge,
  Info,
  Pause,
  Play,
  SlidersHorizontal,
  Timer,
  Zap,
} from 'lucide-react'
import { clamp, sampleTime, hz, metric, short, num, normal, type Analysis, analyze, type Source } from './dsp'
import {
  coherent,
  adcFom,
  budget,
  settling,
  histogram,
  staticDNL,
  sar,
  capArray,
  cdacStream,
  centroid,
  switchTrace,
  type CapModel,
} from './models'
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
  baseName,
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

export function SignalTools({ a, id, notify }: Props) {
  if (id === 'wave') return <Wave a={a} notify={notify} key={a.source.name} />
  return <Codes key={a.source.name + id} a={a} linear={id === 'linearity'} />
}
function Wave({ a }: { a: Analysis; notify: Notify }) {
  const [count, size] = useState(Math.min(128, a.x.length)),
    [offset, shift] = useState(0),
    [step, stairs] = useState(true)
  const v = a.x.subarray(offset, offset + count)
  let sq = 0,
    sum = 0
  for (const y of v) {
    sq += y * y
    sum += y
  }
  const [min, max] = minMax(v)
  const t = (i: number) => sampleTime(a.source, a.p.start + i, a.p.fs) * 1e6
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['峰峰值', short(max - min, 4), 'FS'],
            ['均方根', short(Math.sqrt(sq / count), 4), 'FS'],
            ['直流偏置', short(sum / count, 5), 'FS'],
            ['采样间隔', short(1e9 / a.p.fs, 4), 'ns'],
          ]}
        />
        <Panel
          title="采样波形"
          icon={<Activity />}
          action={
            <Seg
              items={[
                [1, '阶梯'],
                [0, '连线'],
              ]}
              active={step ? 1 : 0}
              set={(v) => stairs(!!v)}
            />
          }
        >
          <Plot
            lines={[{ y: v, label: 'ADC 输出' }]}
            xLabel="时间 (µs)"
            x0={t(offset)}
            x1={t(offset + count - 1)}
            yLabel="归一化幅度 (FS)"
            min={Math.min(-1.1, min - 0.05)}
            max={Math.max(1.1, max + 0.05)}
            points
            step={step}
          />
        </Panel>
        <Panel
          title="采样点"
          action={downloadBtn('当前区间', () =>
            saveCSV(baseName(a.source.name) + '_wave.csv', [
              ['index', 'time_s', 'normalized'],
              ...Array.from(v, (y, i) => [a.p.start + offset + i, t(offset + i) / 1e6, y]),
            ]),
          )}
        >
          <div className="scroll-table tabular">
            <table>
              <thead>
                <tr>
                  <th>样本序号</th>
                  <th>时间 (µs)</th>
                  <th>幅度 (FS)</th>
                </tr>
              </thead>
              <tbody>
                {Array.from(v.slice(0, 12), (y, i) => (
                  <tr key={i}>
                    <td>{offset + i + a.p.start}</td>
                    <td>{short(t(offset + i), 6)}</td>
                    <td>{metric(y, 7)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small-note" style={{ marginTop: 10 }}>
            表格显示当前区间的前 12 点。
          </p>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel
          title="视图设置"
          icon={<SlidersHorizontal />}
          reset={() => {
            size(Math.min(128, a.x.length))
            shift(0)
            stairs(true)
          }}
        >
          <Field label="显示样本数">
            <Select
              label="显示样本数"
              value={count}
              items={Array.from(new Set([...countOptions.filter((n) => n <= a.x.length), a.x.length, count]))
                .sort((a, b) => a - b)
                .map((n) => [n, num(n)] as [number, string])}
              change={(n) => {
                size(n)
                shift(Math.min(offset, a.x.length - n))
              }}
            />
          </Field>
          <Field label="起点（相对分析段）">
            <NumberBox
              label="波形起点"
              min={0}
              max={a.x.length - count}
              step={1}
              value={offset}
              change={shift}
            />
          </Field>
          {count < a.x.length && (
            <Range label="浏览位置" min={0} max={a.x.length - count} value={offset} change={shift} />
          )}
          <div className="inline-actions">
            <button
              className="button sm"
              disabled={!offset}
              onClick={() => shift(Math.max(0, offset - count))}
            >
              <ChevronLeft />
              上一段
            </button>
            <button
              className="button sm"
              disabled={offset + count >= a.x.length}
              onClick={() => shift(Math.min(a.x.length - count, offset + count))}
            >
              下一段
              <ChevronRight />
            </button>
          </div>
          <div className="hint">
            <Info />
            当前分析段共 {num(a.x.length)} 点。可在频谱分析的高级设置中调整起始样本。
          </div>
        </Panel>
      </div>
    </div>
  )
}

function Codes({ a, linear }: { a: Analysis; linear: boolean }) {
  const [bits, b] = useState(clamp(a.source.bits ?? (linear ? 8 : 10), 2, 16)),
    [ramp, demo] = useState(linear),
    [view, show] = useState('dnl'),
    [mode, format] = useState('count')
  const c = useMemo(() => {
    if (!ramp) return histogram(a.x, bits)
    const r = normal(91)
    return Float64Array.from({ length: 2 ** bits }, (_, k) =>
      Math.round(128 * (1 + 0.15 * Math.sin(k * 0.14) + 0.045 * r())),
    )
  }, [a, bits, ramp])
  const { dnl, inl, mean, missing } = staticDNL(c)
  const [dmin, dmax] = minMax(dnl),
    [imin, imax] = minMax(inl)
  const total = c.reduce((x, y) => x + y, 0),
    misses = c.filter((x) => x === 0).length
  const display = linear
    ? view === 'dnl'
      ? dnl
      : inl
    : mode === 'count'
      ? c
      : c.map((n) => (100 * n) / total)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        {linear && (
          <div className={'hint ' + (ramp ? '' : 'warning')}>
            {ramp ? <Info /> : <AlertTriangle />}
            {ramp
              ? '当前使用独立的模拟斜坡计数示例，未使用标题中的正弦文件。选择「当前文件」可分析实际均匀斜坡数据。'
              : '仅对均匀覆盖全量程的慢斜坡有效。若当前为正弦、直流或其他信号，以下 DNL / INL 没有测量意义。'}
          </div>
        )}
        {linear ? (
          <Stats
            items={[
              ['DNL 峰值', mean ? metric(Math.max(-dmin, dmax), 3) : '—', 'LSB'],
              ['INL 峰值', mean ? metric(Math.max(-imin, imax), 3) : '—', 'LSB'],
              ['未命中内部码', num(missing)],
              ['平均命中次数', short(mean, 1)],
            ]}
          />
        ) : (
          <Stats
            items={[
              ['样本总数', num(total)],
              ['码字数', num(c.length)],
              ['未命中码', num(misses)],
              ['覆盖率', metric(100 * (1 - misses / c.length), 1), '%'],
            ]}
          />
        )}
        <Panel
          title={linear ? '静态线性度' : '码字分布'}
          icon={<ChartColumn />}
          action={
            linear ? (
              <Seg
                items={[
                  ['dnl', 'DNL'],
                  ['inl', 'INL'],
                ]}
                active={view}
                set={show}
              />
            ) : (
              <Seg
                items={[
                  ['count', '次数'],
                  ['pct', '占比'],
                ]}
                active={mode}
                set={format}
              />
            )
          }
        >
          {linear && !mean ? (
            <div className="hint warning">没有内部码命中，请检查输入格式和信号幅度。</div>
          ) : (
            <Plot
              lines={[
                {
                  y: display,
                  label: linear ? view.toUpperCase() : '命中分布',
                  color: linear && view === 'inl' ? colors[1] : colors[0],
                },
              ]}
              bars={!linear || view === 'dnl'}
              x0={linear ? 1 : 0}
              x1={display.length - (linear ? 0 : 1)}
              min={!linear ? 0 : undefined}
              xLabel={linear && view === 'inl' ? '码字转换边界' : '输出码'}
              yLabel={linear ? '误差 (LSB)' : mode === 'count' ? '样本数' : '占比 (%)'}
            />
          )}
        </Panel>
        <Panel title="计算说明" icon={<Info />}>
          <div className="card-text">
            {linear
              ? '忽略端点的饱和码，内部每码的 DNL = 命中数 / 平均命中数 − 1。INL 为 DNL 的累加和，按内部码宽的端点归一化。命中次数不足会显著放大统计误差。'
              : '按选定分辨率，把 [−1, 1) 的归一化数据量化为偏移二进制码，越界值合并到两端。未覆盖的码字可能由输入范围或样本量不足引起。'}
          </div>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel title={linear ? '测试设置' : '直方图设置'} icon={<SlidersHorizontal />}>
          {linear && (
            <Field label="分析输入">
              <Select
                label="分析输入"
                items={[
                  [1, '斜坡示例'],
                  [0, '当前文件'],
                ]}
                value={ramp ? 1 : 0}
                change={(v) => demo(!!v)}
              />
            </Field>
          )}
          <Range label="分辨率" min={2} max={16} unit="bit" value={bits} change={b} />
          <button
            className="button full-btn primary"
            onClick={() =>
              saveCSV((ramp ? 'Ramp_demo' : baseName(a.source.name)) + '_codes.csv', [
                linear ? ['code', 'count', 'DNL_LSB', 'INL_at_lower_edge_LSB'] : ['code', 'count', 'percent'],
                ...Array.from(c, (n, i) =>
                  linear
                    ? [i, n, i && i < c.length - 1 && mean ? dnl[i - 1] : '', i && mean ? inl[i - 1] : '']
                    : [i, n, (n / total) * 100],
                ),
              ])
            }
          >
            <Download />
            导出码字表
          </button>
          {linear && mean < 32 && <p className="small-note">平均命中次数较少，建议增加斜坡采样点数。</p>}
        </Panel>
      </div>
    </div>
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
          <div className="scroll-table tabular">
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

function displayTime(seconds: number) {
  return seconds >= 1e-3
    ? short(seconds * 1e3, 3) + ' ms'
    : seconds >= 1e-6
      ? short(seconds * 1e6, 3) + ' µs'
      : seconds >= 1e-9
        ? short(seconds * 1e9, 3) + ' ns'
        : seconds >= 1e-12
          ? short(seconds * 1e12, 3) + ' ps'
          : short(seconds * 1e15, 4) + ' fs'
}
function Budget() {
  const init = { enob: 14, vpp: 1, bw: 100, osr: 16, temp: 27, fin: 75, sarBits: 10, share: 45 }
  const [p, set] = useToolState('budget', init),
    [weights, distribute] = useToolState('weights', [30, 20, 25, 15, 10])
  const b = budget(p.enob, p.vpp, p.bw * 1e3, p.osr, p.temp, p.fin * 1e3)
  const timing = settling(b.fs, p.sarBits, p.share / 100)
  const total = weights.reduce((a, c) => a + c, 0)
  const frac = weights.map((v) => v / total),
    amplitudes = frac.map((k) => b.e * Math.sqrt(k))
  const cap = (b.kT / (amplitudes[0] ** 2 * p.osr)) * 1e12
  const labels = ['采样开关', '比较器', '量化噪声', '放大器', '参考电压']
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['目标 SNDR', metric(b.target), 'dB'],
            ['总误差上限', short(b.e * 1e6, 4), 'µV rms'],
            ['所需采样率', hz(b.fs)],
            ['采样电容下限', short(cap, 5), 'pF'],
          ]}
        />
        <Panel
          title="带内噪声功率分配"
          icon={<Gauge />}
          action={downloadBtn('导出预算', () =>
            saveCSV('noise_budget.csv', [
              ['Source', 'power_pct', 'input_referred_uVrms'],
              ...labels.map((l, i) => [l, frac[i] * 100, amplitudes[i] * 1e6]),
            ]),
          )}
        >
          <div className="weight-bars">
            {frac.map((v, i) => (
              <span key={i} style={{ flex: v, background: colors[i] }} />
            ))}
          </div>
          <div className="allocation">
            {weights.map((v, i) => (
              <div key={i}>
                <span>
                  <i style={{ background: colors[i] }} />
                  {labels[i]}
                </span>
                <input
                  type="range"
                  aria-label={labels[i]}
                  min={1}
                  max={100}
                  value={v}
                  style={
                    {
                      '--handle': colors[i],
                      background: `linear-gradient(to right, ${colors[i]} ${(v - 1) / 0.99}%, #e3e9f3 ${(v - 1) / 0.99}%)`,
                    } as React.CSSProperties
                  }
                  onChange={(e) => distribute(weights.map((t, j) => (i === j ? +e.target.value : t)))}
                />
                <b>{metric(frac[i] * 100, 1)}%</b>
                <strong>{short(amplitudes[i] * 1e6, 4)} µV</strong>
              </div>
            ))}
          </div>
          <p className="small-note">滑块为相对权重。功率份额自动归一到 100%，各项电压为输入等效 RMS。</p>
        </Panel>
        <Panel
          title="SAR 建立时间"
          icon={<Timer />}
          action={downloadBtn('导出时序', () =>
            saveCSV('settling.csv', [
              [
                'fs_Hz',
                'SAR_bits',
                'total_settling_pct',
                'settling_per_bit_s',
                'max_tau_s',
                'min_bandwidth_Hz',
              ],
              [b.fs, p.sarBits, p.share, timing.duration, timing.tauMax, timing.bandwidth],
            ]),
          )}
        >
          <div className="settling-inputs">
            <Range
              label="SAR 量化位数"
              min={4}
              max={18}
              value={p.sarBits}
              unit="bit"
              change={(sarBits) => set({ ...p, sarBits })}
            />
            <Range
              label="DAC 建立时间占比"
              min={5}
              max={95}
              value={p.share}
              unit="%"
              change={(share) => set({ ...p, share })}
            />
          </div>
          <div className="settling-results">
            <div className="soft-card">
              <label>每位可用时间</label>
              <strong>{displayTime(timing.duration)}</strong>
            </div>
            <div className="soft-card">
              <label>时间常数上限</label>
              <strong>{displayTime(timing.tauMax)}</strong>
            </div>
            <div className="soft-card">
              <label>闭环带宽下限</label>
              <strong>{hz(timing.bandwidth, 3)}</strong>
            </div>
          </div>
          <p className="small-note">
            按 {hz(b.fs)} 采样，将一个转换周期的 {p.share}% 平均分配给 {p.sarBits} 次 DAC
            建立。按满量程阶跃、一阶响应和 0.5 LSB 误差估算，未计入压摆限制与多极点效应。
          </p>
        </Panel>
        <Panel title="预算假设" icon={<Info />}>
          <div className="card-text">
            <p>
              采用满量程正弦和相互独立的噪声源，假设失真可忽略。总预算为 Vpp / (2√2) ×
              10^(−SNDR/20)。若要预留失真裕度，请提高目标位数。
            </p>
            <p>
              单端、未经整形的白采样噪声按 kT/(C × OSR) 估算。比较器带内预算为{' '}
              <b>{short(amplitudes[1] * 1e6, 4)} µV rms</b>
              ，需结合实际注入点传递函数才能反推比较器本身的输入噪声。
            </p>
            <p>
              若全部误差只由采样抖动引起，RMS 上限约 <b>{short(b.jitter * 1e12, 5)} ps</b>
              。这是独立的上限估算。
            </p>
          </div>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel
          title="目标规格"
          icon={<SlidersHorizontal />}
          reset={() => {
            set(init)
            distribute([30, 20, 25, 15, 10])
          }}
        >
          <Range
            label="目标 ENOB"
            min={5}
            max={22}
            value={p.enob}
            unit="bit"
            step={0.5}
            change={(v) => set({ ...p, enob: v })}
          />
          {(
            [
              ['vpp', '差分或单端满量程', 'Vpp', 0.001, 20],
              ['bw', '信号带宽', 'kHz', 0.00001, 1e8],
              ['osr', '过采样率 OSR', '×', 1, 4096],
              ['temp', '温度', '°C', -273, 500],
              ['fin', '抖动测试输入', 'kHz', 0.000001, 1e8],
            ] as const
          ).map(([k, t, u, min, max]) => (
            <Field label={t} key={k}>
              <NumberBox
                label={t}
                unit={u}
                value={p[k]}
                min={min}
                max={max}
                change={(v) => set({ ...p, [k]: v })}
              />
            </Field>
          ))}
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
          <div className="scroll-table tabular">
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

function Power() {
  const init = { fs: 10, supply: 1.2, bits: 10, staticUA: 7, osr: 1, sndr: 58 }
  const [p, set] = useToolState('power', init),
    [e, energy] = useToolState('power-energy', [1.3, 0.12, 0.17, 0.8])
  const labels = ['CDAC 切换', '比较器', 'SAR 逻辑', '时钟与参考', '静态偏置']
  const uW = e.map((v, i) => v * p.fs * (i === 1 || i === 2 ? p.bits : 1)).concat(p.supply * p.staticUA)
  const total = uW.reduce((a, c) => a + c, 0)
  const f = adcFom(p.sndr, (p.fs * 1e6) / (p.osr * 2), total * 1e-6)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['总功耗', short(total, 4), 'µW'],
            ['每次转换能量', short(total / p.fs, 4), 'pJ'],
            ['Walden', total ? short(f.walden, 4) : '—', 'fJ/step'],
            ['Schreier', total ? metric(f.schreier) : '—', 'dB'],
          ]}
        />
        <Panel
          title="模块功耗"
          icon={<Zap />}
          action={downloadBtn('功耗表', () =>
            saveCSV('power.csv', [['Module', 'uW'], ...labels.map((l, i) => [l, uW[i]])]),
          )}
        >
          <div className="weight-bars">
            {uW.map((v, i) => (
              <span key={i} style={{ flex: v, background: colors[i] }} />
            ))}
          </div>
          <div className="scroll-table tabular">
            <table>
              <thead>
                <tr>
                  <th>模块</th>
                  <th>每次转换的事件数</th>
                  <th>功耗 (µW)</th>
                  <th>占比</th>
                </tr>
              </thead>
              <tbody>
                {labels.map((l, i) => (
                  <tr key={l}>
                    <td>
                      <i className="color-dot" style={{ background: colors[i] }} />
                      {l}
                    </td>
                    <td>{i === 1 || i === 2 ? p.bits : i < 4 ? 1 : '持续'}</td>
                    <td>{short(uW[i], 5)}</td>
                    <td>{total ? metric((uW[i] / total) * 100, 1) + '%' : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="事件能量">
          <div className="inline-inputs">
            {e.map((v, i) => (
              <Field label={labels[i] + (i === 1 || i === 2 ? ' / bit' : ' / 转换')} key={i}>
                <NumberBox
                  label={labels[i]}
                  min={0}
                  max={1e6}
                  unit="pJ"
                  value={v}
                  change={(x) => energy(e.map((k, j) => (i === j ? x : k)))}
                />
              </Field>
            ))}
          </div>
          <p className="card-text" style={{ marginTop: 17 }}>
            动态功耗按事件能量 × 每次转换事件数 × 采样率求和，静态功耗为 VDD × 电流。默认值仅为示例。FoM
            使用有效采样率 Fs / OSR，SNDR 独立指定。
          </p>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel
          title="工作条件"
          icon={<SlidersHorizontal />}
          reset={() => {
            set(init)
            energy([1.3, 0.12, 0.17, 0.8])
          }}
        >
          <Range
            label="SAR 位数"
            min={3}
            max={20}
            value={p.bits}
            unit="bit"
            change={(bits) => set({ ...p, bits })}
          />
          {(
            [
              ['fs', '采样频率', 'MHz', 1e-6],
              ['supply', '供电电压', 'V', 0.001],
              ['staticUA', '静态电流', 'µA', 0],
              ['osr', '过采样率', '×', 1],
              ['sndr', 'SNDR', 'dB', 0],
            ] as const
          ).map(([k, t, u, min]) => (
            <Field key={k} label={t}>
              <NumberBox
                label={t}
                value={p[k]}
                unit={u}
                min={min}
                max={k === 'sndr' ? 200 : 1e6}
                change={(v) => set({ ...p, [k]: v })}
              />
            </Field>
          ))}
        </Panel>
      </div>
    </div>
  )
}

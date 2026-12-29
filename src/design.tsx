import {
  successivePage as Successive,
  samplingPage,
  budgetPage as Budget,
  powerPage as Power,
} from '../_build/adc-view.mjs'
import { useState, useMemo } from 'react'
import { ArrowRight, CircuitBoard, Download, Play, SlidersHorizontal } from 'lucide-react'
import { metric, short, type Analysis, analyze, type Source } from './dsp'
import { capArray, cdacStream, centroid, type CapModel } from './models'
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
  return samplingPage(a.p.fs, a.p.n, a.tones[0].freq, notify)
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

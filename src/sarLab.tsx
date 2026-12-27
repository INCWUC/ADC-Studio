import { defaultLoop, type LoopConfig } from './nsLoop'
import { useMemo, useState, useRef, useEffect, useLayoutEffect } from 'react'
import {
  CircuitBoard,
  SlidersHorizontal,
  ArrowRight,
  Download,
  Upload,
  RotateCcw,
  Layers,
  Activity,
  ChevronRight,
  ChevronLeft,
  Play,
  Pause,
  ChartNoAxesCombined,
  FileDown,
} from 'lucide-react'
import { type Analysis, type Source, num, short, metric, analyze, clamp } from './dsp'
import {
  prepareTool,
  Field,
  Panel,
  Stats,
  Seg,
  Select,
  save,
  saveCSV,
  Modal,
  useToolState,
  useSize,
  type Notify,
} from './ui'
import { Plot } from './charts'
import { DesignTools } from './design'
import {
  buildSar,
  checkSar,
  defaultSar,
  presetWeights,
  replaceWeights,
  spectreSar,
  convertSar,
  transferSar,
  redundancy,
  sarStream,
  yieldRow,
  type Step,
  type SarConfig,
} from './sarCore'
import { type Props, box, timing, useSweep, parseList, messageOf } from './sarWidgets'
import { SwitchPage } from './switchPage'
import { CalibrationPage } from './calibrationPage'
import { workbook } from './workbook'

function bankLayout(count: number) {
  return { '--half': Math.ceil(count / 2), '--third': Math.ceil(count / 3) } as React.CSSProperties
}

function Settings({ c, commit, close }: { c: SarConfig; commit: (d: SarConfig) => void; close: () => void }) {
  const [v, set] = useState(c)
  const [text, edit] = useState(c.weights.join(', '))
  const [error, warn] = useState('')
  const file = useRef<HTMLInputElement>(null)
  const patch = (s: Partial<SarConfig>) => set((old) => ({ ...old, ...s }))
  const replace = (s: SarConfig) => {
    set(s)
    edit(s.weights.join(', '))
    warn('')
  }
  const preset = (bits: number, k: number) => {
    const w = presetWeights(bits, k)
    replace({ ...v, ...replaceWeights(bits, w) })
  }
  function updated() {
    const w = parseList(text)
    const changed = w.length !== v.weights.length || w.some((k, i) => k !== v.weights[i])
    return checkSar(changed ? { ...v, ...replaceWeights(v.bits, w) } : v)
  }
  const apply = (exporting = false) => {
    try {
      const d = updated()
      if (exporting) {
        save(
          'SAR_design.json',
          JSON.stringify({ schema: 'adc-sar-1', design: d }, null, 2),
          'application/json',
        )
        return
      }
      commit(d)
      close()
    } catch (e) {
      warn(messageOf(e))
    }
  }
  return (
    <Modal title="共享 SAR 设计" usage="design" close={close} wide icon={<CircuitBoard />}>
      <div className="stack sar-settings">
        <div className="sar-fields">
          {box('目标分辨率', v.bits, (bits) => preset(bits, v.weights.length - v.bits), 4, 14, 'bit', true)}
          {box('参考电压', v.vref, (vref) => patch({ vref }), 0.01, 20, 'V')}
          {box('采样率', v.fs, (fs) => patch({ fs }), 0.001, 1e5, 'MS/s')}
        </div>
        <div className="inline-actions">
          <b>数字位权 · 从第一拍到最后一拍</b>
          <div className="lab-actions">
            {[0, 1, 2, 3, 4].map((k) => (
              <button className="button sm" key={k} onClick={() => preset(v.bits, k)}>
                {k ? '+' + k + ' 拍' : '二进制'}
              </button>
            ))}
          </div>
        </div>
        <textarea aria-label="自定义位权" value={text} onChange={(e) => edit(e.target.value)} rows={2} />
        <p className="lab-note">
          一项对应一次比较，单位为目标 LSB。支持 N 至 N + 4
          项，顺序即试探顺序。切换预设或重写位权将重置逐位修调、自定义开关序列和手动校准系数。
        </p>
        <div className="sar-fields">
          {box('单位电容', v.cu, (cu) => patch({ cu }), 0.01, 1e4, 'fF')}
          {box('单位失配 σ', v.sigma, (sigma) => patch({ sigma }), 0, 30, '%')}
          {box('失配种子', v.seed, (seed) => patch({ seed }), 1, 1e8, '', true)}
        </div>
        <div className="hint">
          六个实验页共用此设计。默认示例为 10 bit、12 次比较，D1 带 +0.3%
          系统偏差。工程文件会保存设计参数与已导入的实验数据。
        </div>
        {error && (
          <div role="alert" className="error-text">
            {error}
          </div>
        )}
        <input
          type="file"
          hidden
          aria-label="导入 SAR 设计"
          accept=".json"
          ref={file}
          onChange={async (e) => {
            const f = e.target.files?.[0]
            e.target.value = ''
            if (!f) return
            try {
              if (f.size > 65536) throw Error('设计文件过大。')
              const j = JSON.parse(await f.text())
              if (j.schema !== 'adc-sar-1') throw Error('请选择 SAR_design.json。')
              replace(checkSar(j.design))
            } catch (e) {
              warn(messageOf(e))
            }
          }}
        />
        <div className="inline-actions">
          <button className="plain" onClick={() => replace(defaultSar())}>
            <RotateCcw />
            恢复示例
          </button>
          <div className="lab-actions">
            <button className="button sm" onClick={() => file.current?.click()}>
              <Upload />
              读取 JSON
            </button>
            <button className="button sm" onClick={() => apply(true)}>
              <FileDown />
              导出设计
            </button>
            <button className="button primary" onClick={() => apply()}>
              应用设计
            </button>
          </div>
        </div>
      </div>
    </Modal>
  )
}
function ArrayPage(p: Props) {
  const { a, patch } = p,
    { c, n, group } = a
  const [i, pick] = useState(0),
    [plot, choose] = useState<'inl' | 'dnl' | 'weights'>('weights')
  const k = Math.min(i, n - 1)
  const [strip, { width }] = useSize<HTMLDivElement>()
  const [overflow, showLocator] = useState(false)
  const column = Math.max(
    52,
    ...[...a.p.caps, ...a.m.caps, a.p.dummy, a.m.dummy].map((cap) => 6.35 * short(cap, 3).length + 6),
  )
  const center = (j: number) => {
    const host = strip.current!
    const target = host.querySelectorAll('.side-p button')[j]?.getBoundingClientRect()
    if (target)
      host.scrollLeft +=
        target.left + target.width / 2 - host.getBoundingClientRect().left - host.clientWidth / 2
  }
  useLayoutEffect(() => {
    const host = strip.current!
    const clipped = host.scrollWidth > host.clientWidth + 1
    showLocator(clipped)
    if (clipped) center(k)
  }, [width, k, column, n, c.sections])
  const r = useMemo(() => transferSar(a), [a])
  const data = [
    ['stage', 'node', 'nominal_LSB', 'P_fF', 'N_fF', 'real_LSB', 'trim_pct'],
    ...c.weights.map((v, j) => [j + 1, group[j], v, a.p.caps[j], a.m.caps[j], a.actual[j], c.trim[j]]),
  ]
  const node = (g: number) => (g ? 'X' + g : 'TOP')
  const setTrim = (v: number) => patch({ trim: c.trim.map((x, j) => (j === k ? v : x)) })
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['双侧总电容', short((a.p.total + a.m.total) / 1000, 4), 'pF'],
            ['电容面积估算', short(a.area, 1), 'µm²'],
            ['DNL 峰值', metric(r.dPeak, 3), 'LSB'],
            ['INL 峰值', metric(r.iPeak, 3), 'LSB'],
          ]}
        />
        <Panel
          title="全差分电容阵列"
          cls="array-panel"
          icon={<CircuitBoard />}
          action={
            <button className="plain" onClick={() => save('SAR_CDAC.scs', spectreSar(a))}>
              <Download />
              Spectre 网表
            </button>
          }
        >
          {overflow && (
            <div className="array-locator" style={bankLayout(n)} role="group" aria-label="定位电容">
              {c.weights.map((_, j) => (
                <button
                  key={j}
                  aria-label={'定位到 D' + (j + 1)}
                  aria-pressed={k === j}
                  onClick={() => {
                    pick(j)
                    center(j)
                  }}
                >
                  D{j + 1}
                </button>
              ))}
            </div>
          )}
          <div className="sar-scroll" tabIndex={0} ref={strip} aria-label="全差分电容阵列">
            <div className="sar-network" style={{ '--cap-min': column + 'px' } as React.CSSProperties}>
              {(['p', 'm'] as const).map((s, idx) => (
                <div key={s} className={'sar-side side-' + s}>
                  <span>{idx ? 'VN' : 'VP'}</span>
                  {c.weights.map((_, j) => (
                    <div className="sar-wire" key={j}>
                      {j > 0 && group[j] !== group[j - 1] && (
                        <div className="sar-bridge">
                          <b>{short(a[s].bridges[group[j] - 1], 3)}</b>
                          <i />X{group[j]}
                        </div>
                      )}
                      <button
                        className={'sar-cap' + (j === k ? ' chosen' : '')}
                        aria-label={(idx ? 'N' : 'P') + ' 侧 D' + (j + 1)}
                        aria-pressed={k === j}
                        onClick={() => pick(j)}
                        title={node(group[j]) + ' · ' + a[s].caps[j] + ' fF'}
                      >
                        <i />
                        <b>D{j + 1}</b>
                        <small>{short(a[s].caps[j], 3)}</small>
                      </button>
                    </div>
                  ))}
                  <div className="sar-cap sar-dummy">
                    <i />
                    <b>Dummy</b>
                    <small>{short(a[s].dummy, 3)}</small>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="code-read">
            <b>
              D{k + 1} · {node(group[k])}
            </b>
            <span>P {short(a.p.caps[k], 4)} fF</span>
            <span>N {short(a.m.caps[k], 4)} fF</span>
            <span>实际 {short(a.actual[k], 5)} LSB</span>
            <span>偏差 {short(a.actual[k] - c.weights[k], 5)} LSB</span>
          </div>
          <div className="sar-fields">
            {box('D' + (k + 1) + ' 系统偏差', c.trim[k], setTrim, -90, 100, '%')}
            {box(
              'D' + (k + 1) + ' 标称位权',
              c.weights[k],
              (w) => {
                const weights = c.weights.map((v, j) => (j === k ? w : v))
                patch({ weights, correction: { weights, bias: 0 } })
              },
              0.001,
              a.M,
              'LSB',
            )}
          </div>
          <p className="lab-note">
            点击任一电容编辑同一拍的 P/N 支路，图中数值单位为
            fF。顶板寄生进入节点矩阵，底板寄生计入参考端口电荷。面积仅按标称工艺密度估算。
          </p>
        </Panel>
        <Panel
          title="位权与静态线性度"
          icon={<Activity />}
          action={
            <button className="plain" onClick={() => saveCSV('SAR_weights.csv', data)}>
              <Download />
              位权表
            </button>
          }
        >
          <Seg<'inl' | 'dnl' | 'weights'>
            items={[
              ['weights', '位权偏差'],
              ['dnl', 'DNL'],
              ['inl', 'INL'],
            ]}
            active={plot}
            set={choose}
          />
          {plot === 'inl' && r.reversals ? (
            <div className="hint warning">检测到 {r.reversals} 次码序回退，无法定义单值转换点 INL。</div>
          ) : (
            <Plot
              lines={[
                {
                  y: plot === 'weights' ? a.actual.map((v, j) => v - c.weights[j]) : r[plot],
                  label: plot === 'weights' ? '实际 − 标称' : plot.toUpperCase(),
                },
              ]}
              bars={plot !== 'inl'}
              integerTicks
              selected={plot === 'weights' ? k : undefined}
              onSelect={plot === 'weights' ? pick : undefined}
              xLabel={plot === 'weights' ? '比较拍次' : '输出码'}
              x0={plot === 'weights' ? 1 : 0}
              x1={plot === 'weights' ? a.n : a.M - 1}
              yLabel="LSB"
            />
          )}
          <p className="lab-note">
            按确定性判决树积分，含首尾码。失码 {r.missing} 个 · 回退 {r.reversals} 次。若有回退，DNL
            图只表示等效占用宽度偏差。
          </p>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel title="阵列结构" icon={<Layers />} cls="lab-controls">
          <Field label="差分拓扑">
            <Select
              label="差分拓扑"
              value={c.sections}
              items={[
                [1, '单段全差分'],
                [2, '两段 · 单桥接'],
                [3, '三段 · 双桥接'],
              ]}
              change={(sections) => patch({ sections })}
            />
          </Field>
          {box('单位电容 Cu', c.cu, (cu) => patch({ cu }), 0.01, 1e4, 'fF')}
          {box('Dummy', c.dummy, (dummy) => patch({ dummy }), 0.001, 1e4, 'Cu')}
          {box('顶板寄生', c.top, (top) => patch({ top }), 0, 1e5, 'fF')}
          {c.sections > 1 &&
            box('每个桥节点寄生', c.bridgePar, (bridgePar) => patch({ bridgePar }), 0, 1e5, 'fF')}
          {box('底板寄生比', c.bottom, (bottom) => patch({ bottom }), 0, 100, '%')}
          {box('电容密度', c.density, (density) => patch({ density }), 0.01, 1e4, 'fF/µm²')}
          {box('单位失配 σ', c.sigma, (sigma) => patch({ sigma }), 0, 30, '%')}
          {box('失配种子', c.seed, (seed) => patch({ seed }), 1, 1e8, '', true)}
          <a className="button primary" href="#yield">
            检查失配良率 <ArrowRight />
          </a>
        </Panel>
      </div>
    </div>
  )
}
function Conversion(p: Props) {
  const { a, patch, add } = p,
    { c, n, M } = a
  const [index, set] = useState(0),
    [running, run] = useState(false)
  const rows: Step[] = [],
    final = convertSar(a, c.input * M, rows)
  const i = clamp(index, 0, n - 1),
    s = rows[i],
    volts = c.vref / M
  useEffect(() => {
    if (!running) return
    if (i === n - 1) {
      run(false)
      return
    }
    const timer = setTimeout(() => set(i + 1), 620)
    return () => clearTimeout(timer)
  }, [running, i, n])
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['输入电压', short(c.input * c.vref, 5), 'V'],
            ['当前比较', String(i + 1) + ' / ' + n],
            ['最终输出码', String(final.code)],
            ['最终残差', short(final.residual * volts * 1000, 4), 'mV'],
          ]}
        />
        <Panel
          title="逐拍判决"
          cls="sar-steps"
          icon={<Activity />}
          action={
            <button
              className="plain"
              onClick={() =>
                saveCSV('SAR_decisions.csv', [
                  [
                    'cycle',
                    'trial_V',
                    'settled_V',
                    'threshold_V',
                    'decision',
                    'dac_V',
                    'residual_V',
                    'digital_LSB',
                  ],
                  ...rows.map((r, k) => [
                    k + 1,
                    r.trial * volts,
                    r.settled * volts,
                    (r.settled + a.shift[k] - c.offset) * volts,
                    r.decision,
                    r.dac * volts,
                    r.residual * volts,
                    r.digital,
                  ]),
                ])
              }
            >
              <Download />
              判决记录
            </button>
          }
        >
          <div className="sar-register" style={bankLayout(rows.length)}>
            {rows.map((r, j) => (
              <button
                key={j}
                className={i === j ? 'hot' : j < i ? 'past' : ''}
                aria-pressed={i === j}
                onClick={() => {
                  run(false)
                  set(j)
                }}
              >
                <small>D{j + 1}</small>
                <b>{j <= i ? r.decision : '·'}</b>
              </button>
            ))}
          </div>
          <div className="code-read">
            <b>D{i + 1}</b>试探 {short(s.trial * volts, 6)} V{' '}
            <span>建立误差 {short(s.settled - s.trial, 5)} LSB</span>
            <span>判决门限 {short((s.settled + a.shift[i] - c.offset) * volts, 6)} V</span>
            <span>剩余 {short(s.residual, 4)} LSB</span>
          </div>
          <Plot
            lines={[
              { label: '输入', y: rows.map(() => c.input * c.vref) },
              { label: '已保留 DAC', y: rows.map((r) => r.dac * volts) },
              { label: '门限', y: rows.map((r, j) => (r.settled + a.shift[j] - c.offset) * volts) },
            ]}
            xLabel="比较拍次"
            integerTicks
            x0={1}
            x1={n}
            yLabel="V"
            points
            step
          />
          <div className="lab-actions">
            <button
              className="button sm"
              disabled={!i}
              onClick={() => {
                run(false)
                set(i - 1)
              }}
            >
              <ChevronLeft />
              上一步
            </button>
            <button
              className="button primary sm"
              onClick={() => {
                if (i === n - 1) set(0)
                run(!running)
              }}
            >
              {running ? <Pause /> : <Play />}
              {running ? '暂停' : '播放'}
            </button>
            <button
              className="button sm"
              disabled={i === n - 1}
              onClick={() => {
                run(false)
                set(i + 1)
              }}
            >
              下一步
              <ChevronRight />
            </button>
            <button
              className="plain"
              onClick={() => {
                run(false)
                set(0)
              }}
            >
              复位
            </button>
          </div>
        </Panel>
        <Panel title="转换残差">
          <Plot
            lines={[{ y: rows.map((r) => r.residual), label: '输入 − 已保留 DAC' }]}
            xLabel="比较拍次"
            integerTicks
            x0={1}
            x1={n}
            yLabel="LSB"
            points
          />
          <p className="lab-note">
            上图按当前输入展示完整转换。下面的码流为独立的 8,192 点相干正弦，残差按输入减去判决后的静态 DAC
            输出计算。
          </p>
          <div className="lab-actions">
            <button
              className="button sm"
              onClick={() => {
                const { source, residual } = sarStream(a)
                saveCSV('SAR_residue.csv', [
                  ['time_s', 'output_code', 'residual_V'],
                  ...Array.from(residual, (v, j) => [
                    j / source.params.fs,
                    ((source.samples[j] + 1) * M) / 2,
                    v,
                  ]),
                ])
              }}
            >
              导出残差码流
            </button>
            <button className="button primary sm" onClick={() => add(sarStream(a).source)}>
              送入频谱分析
              <ArrowRight />
            </button>
          </div>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel title="转换输入">
          {box(
            '输入电平',
            +(c.input * c.vref).toPrecision(10),
            (v) => {
              patch({ input: v / c.vref })
              set(0)
            },
            0,
            c.vref,
            'V',
          )}
        </Panel>
        {timing(p)}
      </div>
    </div>
  )
}
function Redundancy(p: Props) {
  const { a } = p,
    { c } = a,
    r = redundancy(a)
  const dynamic = useMemo(() => {
    const values = [
      a,
      buildSar({ ...c, tau: 0, offset: 0 }),
      buildSar({ ...c, ...replaceWeights(c.bits, presetWeights(c.bits, 0)) }),
    ]
    return values.map((net) => {
      const s = sarStream(net).source
      return analyze(s, s.params).sndr
    })
  }, [a, c])
  const worst = Math.min(...r.rows.map((v) => v.margin))
  const measured = transferSar(a)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['额外比较', String(a.n - c.bits), '拍'],
            ['权重不可达码', r.integer ? String(r.gaps.length) : '—'],
            ['实际失码', String(measured.missing)],
            ['最小裕量', short(worst, 3), 'LSB'],
          ]}
        />
        <Panel title="逐位容错预算" icon={<ChartNoAxesCombined />}>
          <div className={'hint' + (worst < 0 ? ' warning' : '')}>
            {worst < 0
              ? '有 ' + r.rows.filter((v) => v.margin < 0).length + ' 拍超出估算预算，请检查右侧时序设置。'
              : '每拍建立误差上界均在估算预算内。'}{' '}
            {r.integer
              ? r.gaps.length
                ? '首批不可达码 ' + r.gaps.slice(0, 12).join('、')
                : ''
              : '非整数位权仅报告模拟覆盖与判决树结果。'}
          </div>
          <Plot
            lines={[
              { label: '实际重叠', y: r.rows.map((x) => x.overlap) },
              { label: '剩余裕量', y: r.rows.map((x) => x.margin) },
            ]}
            xLabel="比较拍次"
            yLabel="LSB"
            integerTicks
            x0={1}
            x1={a.n}
            points
          />
          <div className="scroll-table readings margin-list">
            <table>
              <thead>
                <tr>
                  {['拍', '位权', '重叠', '提前容限', '滞后容限', '建立上界', '裕量', '所需 ns'].map((s) => (
                    <th key={s}>{s}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.rows.map((v, i) => (
                  <tr key={i}>
                    <td>D{i + 1}</td>
                    {[a.actual[i], v.overlap, v.early, v.late, v.bound, v.margin, v.required].map((x, j) => (
                      <td
                        data-label={
                          ['位权', '重叠', '提前容限', '滞后容限', '建立上界', '裕量', '所需 ns'][j]
                        }
                        key={j}
                        className={x < 0 ? 'sar-bad' : ''}
                      >
                        {short(x, 4)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lab-note">
            单位为 LSB。重叠 = 后续实际位权和 + 1 − 当前位权。容限包含半个 LSB
            误差预算，所需时间基于上一拍残余上界与单极点建立模型。横线代表静态预算已用尽。权重组合可达不保证实际判决一定命中。
          </p>
          <button
            className="plain"
            onClick={() =>
              saveCSV('SAR_budget.csv', [
                [
                  'cycle',
                  'weight',
                  'nominal_overlap',
                  'overlap',
                  'early',
                  'late',
                  'bound',
                  'margin',
                  'required_ns',
                ],
                ...r.rows.map((v, i) => [
                  i + 1,
                  a.actual[i],
                  v.nominal,
                  v.overlap,
                  v.early,
                  v.late,
                  v.bound,
                  v.margin,
                  Number.isFinite(v.required) ? v.required : '',
                ]),
              ])
            }
          >
            <Download />
            导出逐拍预算
          </button>
        </Panel>
      </div>
      <div className="tool-controls">
        {timing(p)}
        <Panel title="SNDR 对照" cls="lab-controls">
          {['当前设计', '充分建立、零失调', '二进制基线'].map((s, i) => (
            <div key={s} className="lab-between">
              <span>{s}</span>
              <b>{metric(dynamic[i])} dB</b>
            </div>
          ))}
          <p className="lab-note">
            相同的 8,192 点正弦。二进制基线沿用
            Cu、分段、时序和失配种子，移除自定义修调。两种拓扑的实际电容和失配分布会有差异。
          </p>
        </Panel>
      </div>
    </div>
  )
}
function YieldPage(p: Props) {
  const { a, patch } = p,
    { c } = a
  const { result, busy, begin, cancel } = useSweep<ReturnType<typeof yieldRow>>(a)
  const rows = result?.rows ?? [],
    total = rows.length,
    pass = rows.filter((v) => v.pass).length
  const ordered = rows
    .slice()
    .sort(
      (x, y) =>
        Number(x.pass) - Number(y.pass) ||
        y.missing - x.missing ||
        y.reversals - x.reversals ||
        y.dnl - x.dnl,
    )
  const table = [
    ['seed', 'DNL_LSB', 'INL_LSB', 'missing', 'reversals', 'pass', 'DNL_limit', 'INL_limit'],
    ...rows.map((r) => [
      r.seed,
      r.dnl,
      Number.isFinite(r.inl) ? r.inl : '',
      r.missing,
      r.reversals,
      Number(r.pass),
      c.dLimit,
      c.iLimit,
    ]),
  ]
  const [page, show] = useState(0)
  const run = () => {
    show(0)
    begin(c.runs, (i) => yieldRow(c, i))
  }
  const max = Math.max(0, ...rows.map((r) => r.dnl))
  const bins = new Array<number>(16).fill(0)
  rows.forEach((r) => bins[Math.min(15, Math.floor((16 * r.dnl) / (max || 1)))]++)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['样本良率', total ? metric((100 * pass) / total) : '—', '%'],
            ['通过', pass + ' / ' + total],
            ['出现失码', String(rows.filter((r) => r.missing).length)],
            ['出现回退', String(rows.filter((r) => r.reversals).length)],
          ]}
        />
        <Panel
          title="峰值 DNL 分布"
          icon={<ChartNoAxesCombined />}
          action={
            <button className={'button sm' + (busy || total ? ' primary' : '')} onClick={busy ? cancel : run}>
              {busy ? '停止抽样' : '开始抽样'}
            </button>
          }
        >
          {busy && <progress max={c.runs} value={total} />}
          {total ? (
            <>
              <Plot
                lines={[{ y: bins, label: '样本数' }]}
                bars
                min={0}
                max={Math.ceil((Math.max(...bins) * 1.05) / 5) * 5}
                x0={0}
                x1={max || 1}
                xLabel="绝对峰值 DNL (LSB)"
                yLabel="样本数"
              />
              <p className="lab-note">
                {total === c.runs ? '抽样完成' : '已计算 ' + total + ' / ' + c.runs + ' 组'} · 最大 DNL{' '}
                {short(max, 4)} LSB。首行对应优先复核的工况。
              </p>
              <div className="lab-actions">
                <button className="button sm" onClick={() => saveCSV('SAR_yield.csv', table)}>
                  导出 CSV
                </button>
                <button
                  className="button sm"
                  onClick={() =>
                    save(
                      'SAR_yield.xlsx',
                      workbook(table),
                      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                    )
                  }
                >
                  导出 Excel
                </button>
              </div>
            </>
          ) : (
            <div className="sar-empty">
              <svg viewBox="0 0 160 74" aria-hidden="true" className="sample-symbol" fill="none">
                <g fill="currentColor">
                  {[9, 16, 29, 44, 53, 44, 29, 16, 9].map((h, i) => (
                    <rect
                      key={i}
                      x={27 + 12 * i}
                      width="9"
                      y={65 - h}
                      height={h}
                      rx="2.5"
                      opacity={0.85 - Math.abs(i - 4) * 0.155}
                    />
                  ))}
                </g>
                <path
                  d="M7 57C49 57 51 6 80 6S111 57 153 57"
                  stroke="var(--trace-teal)"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                />
                <path
                  d="M16 67H144"
                  stroke="currentColor"
                  strokeOpacity=".32"
                  strokeWidth="1.5"
                  strokeLinecap="round"
                />
                <g stroke="var(--trace-teal)" strokeWidth="2" fill="var(--paper)">
                  <circle cx="80" cy="6" r="4" />
                  <circle cx="7" cy="57" r="3" />
                  <circle cx="153" cy="57" r="3" />
                </g>
              </svg>
              <strong>准备抽样 {num(c.runs)} 组差分阵列</strong>
              <p>以当前种子为起点，逐组统计实际失码、码序回退及 DNL / INL。</p>
              <button className="button primary" onClick={run} disabled={busy}>
                <Play />
                运行 {c.runs} 次 Monte Carlo
              </button>
            </div>
          )}
        </Panel>
        {total > 0 && (
          <Panel title="失效优先排序">
            <div className="scroll-table readings yield-list">
              <table>
                <thead>
                  <tr>
                    {['种子', 'DNL', 'INL', '失码', '回退', '判定', '复核'].map((s) => (
                      <th key={s}>{s}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {ordered.slice(page * 10, page * 10 + 10).map((v) => (
                    <tr key={v.seed}>
                      <td>{v.seed}</td>
                      <td data-label="DNL">{metric(v.dnl, 4)}</td>
                      <td data-label="INL">{metric(v.inl, 4)}</td>
                      <td data-label="失码">{v.missing}</td>
                      <td data-label="回退">{v.reversals}</td>
                      <td data-grade="" className={v.pass ? 'sar-good' : 'sar-bad'}>
                        {v.pass ? '通过' : '未通过'}
                      </td>
                      <td data-end="">
                        <button
                          className="plain"
                          disabled={busy}
                          onClick={() => {
                            patch({ seed: v.seed })
                            location.hash = 'cdac'
                          }}
                        >
                          载入阵列
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="lab-actions">
              <button disabled={!page} onClick={() => show(page - 1)}>
                上一页
              </button>
              {page + 1} / {Math.ceil(total / 10)}
              <button disabled={10 * (page + 1) >= total} onClick={() => show(page + 1)}>
                下一页
              </button>
            </div>
          </Panel>
        )}
      </div>
      <div className="tool-controls">
        <Panel title="抽样与判定" cls="lab-controls">
          {box('抽样次数', c.runs, (runs) => patch({ runs }), 1, 1024, '次', true)}
          {box('起始种子', c.seed, (seed) => patch({ seed }), 1, 1e8, '', true)}
          {box('单位失配 σ', c.sigma, (sigma) => patch({ sigma }), 0, 30, '%')}
          {box('DNL 绝对上限', c.dLimit, (dLimit) => patch({ dLimit }), 0.001, 1e5, 'LSB')}
          {box('INL 绝对上限', c.iLimit, (iLimit) => patch({ iLimit }), 0.001, 1e5, 'LSB')}
          <p className="lab-note">
            两侧独立高斯失配。由 m 个单位组成的支路相对 σ 为单位 σ /
            √m。物理值设置正下限。通过要求无失码、无回退且两项峰值均低于上限。修改参数后需重新抽样。
          </p>
        </Panel>
      </div>
    </div>
  )
}
export function SarLab({
  id,
  analysis,
  notify,
  add,
}: {
  id: string
  analysis: Analysis
  notify: Notify
  add: (s: Source) => void
}) {
  const [c, set] = useToolState<SarConfig>('sar-lab', defaultSar)
  const a = useMemo(() => buildSar(c), [c])
  const [editing, open] = useState(false),
    [classic, toggle] = useState(false)
  const p = { a, notify, add, patch: (change: Partial<SarConfig>) => set((v) => ({ ...v, ...change })) }
  return (
    <div className="lab sar-lab" data-manual-view={classic ? 'classic' : undefined}>
      <div className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <CircuitBoard />
          </span>
          <div>
            <strong>
              {classic
                ? '独立基础模型'
                : c.bits + ' bit · ' + a.n + ' 拍 · ' + ['', '单段', '两段桥接', '三段桥接'][c.sections]}
            </strong>
            <small>
              {classic
                ? '使用独立的参数，用于分段排布或理想转换演示'
                : c.vref +
                  ' V · ' +
                  c.fs +
                  ' MS/s · Cu ' +
                  c.cu +
                  ' fF · σ ' +
                  c.sigma +
                  '% · 种子 ' +
                  c.seed}
            </small>
          </div>
        </div>
        <div className="lab-actions">
          {(id === 'cdac' || id === 'sar') && (
            <button className="button sm" onClick={() => toggle(!classic)}>
              {classic ? '返回共享设计' : id === 'sar' ? '基础演示' : '温度计与排布'}
            </button>
          )}
          {!classic && (
            <>
              {(id === 'cdac' || id === 'sar') && (
                <button
                  className="button sm"
                  onClick={() => {
                    prepareTool<LoopConfig>('ns-design', defaultLoop, (p) => ({
                      ...p,
                      shared: true,
                      omit: [],
                      output: 'nominal',
                    }))
                    location.hash = 'ns'
                  }}
                >
                  NS-SAR 闭环 <ArrowRight />
                </button>
              )}
              <a className="button sm" href={id === 'calibration' ? '#cdac' : '#calibration'}>
                {id === 'calibration' ? '查看阵列' : '数字校准'}
                <ArrowRight />
              </a>
              <button className="button primary sm" onClick={() => open(true)}>
                <SlidersHorizontal />
                设计参数
              </button>
            </>
          )}
        </div>
      </div>
      {classic ? (
        <DesignTools id={id} a={analysis} notify={notify} add={add} />
      ) : id === 'cdac' ? (
        <ArrayPage {...p} />
      ) : id === 'sar' ? (
        <Conversion {...p} />
      ) : id === 'switching' ? (
        <SwitchPage {...p} />
      ) : id === 'redundancy' ? (
        <Redundancy {...p} />
      ) : id === 'yield' ? (
        <YieldPage {...p} />
      ) : (
        <CalibrationPage {...p} />
      )}
      {editing && <Settings c={c} commit={set} close={() => open(false)} />}
    </div>
  )
}

import { useMemo, useState } from 'react'
import { Activity, Download, Layers, GitCompareArrows, ArrowRight } from 'lucide-react'
import { metric, short, num } from './dsp'
import { type Strategy, strategies } from './sarCore'
import {
  switching,
  patternItems,
  alignmentExample,
  alignTrace,
  type SwitchStep,
  type AlignOptions,
} from './sarSwitch'
import { Panel, Stats, Field, Select, Seg, save, saveCSV, useToolState } from './ui'
import { Plot } from './charts'
import { type Props, box, useInputFile, useSweep, messageOf } from './sarWidgets'
const defaults: AlignOptions = {
  clk: -1,
  vp: -1,
  vn: -1,
  bit: -1,
  fall: false,
  level: 0.5,
  skip: 0,
  delay: 0,
}

function Alignment({ rows }: { rows: SwitchStep[] }) {
  const input = useInputFile('sar-alignment')
  const [v, change] = useToolState('sar-align-options', defaults)
  const cols =
    input.data?.cols.flatMap((c, i) => (c.kind === 'time' ? [] : [[i, c.name] as [number, string]])) ?? []
  const index = (regex: RegExp) => cols.find((x) => regex.test(x[1]))?.[0] ?? -1
  const s =
    v.clk < 0 && v.vp < 0 && v.vn < 0
      ? {
          ...v,
          clk: index(/clk|clock/i),
          vp: index(/vp|topp|dacp/i),
          vn: index(/vn|topn|dacn/i),
          bit: index(/dec|cmp|comp/i),
        }
      : v
  const patch = (p: Partial<AlignOptions>) => change({ ...s, ...p })
  const field = (label: string, key: 'clk' | 'vp' | 'vn' | 'bit') => (
    <Field label={label}>
      <Select
        label={label}
        items={[[-1, key === 'bit' ? '不比较' : '选择通道'], ...cols]}
        value={s[key]}
        change={(i) => patch({ [key]: i })}
      />
    </Field>
  )
  let result: ReturnType<typeof alignTrace> | undefined,
    error = ''
  if (input.data)
    try {
      result = alignTrace(input.data, s, rows.length)
    } catch (e) {
      error = messageOf(e)
    }
  const measured = result
  const header = [
    'cycle',
    'time_s',
    'model_p_V',
    'model_n_V',
    'measured_p_V',
    'measured_n_V',
    'delta_diff_V',
    'decision',
    'measured_decision',
  ]
  const table = measured?.map((r, i) => [
    i + 1,
    r.time,
    rows[i].vp,
    rows[i].vn,
    r.vp,
    r.vn,
    r.vp - r.vn - rows[i].diff,
    rows[i].decision,
    r.decision,
  ])
  return (
    <Panel title="Cadence 逐拍对齐" icon={<GitCompareArrows />} cls="lab-controls">
      <div className="inline-actions">
        {input.picker('导入顶板波形', () => change(defaults))}
        <button
          className="plain"
          onClick={() => save('SAR_scope.csv', alignmentExample(rows), 'text/csv;charset=utf-8')}
        >
          <Download />
          下载对齐示例
        </button>
      </div>
      <p className="lab-note">
        导入 ViVA CSV / VCSV、Spectre CSV 或
        MAT。按每拍的比较时钟取样，选择与模型输入、策略及电压标尺匹配的一次转换。示例从当前模型生成。
      </p>
      {input.data && (
        <>
          <div className="sar-fields">
            {field('判决时钟', 'clk')}
            {field('正顶板', 'vp')}
            {field('负顶板', 'vn')}
            {field('判决输出', 'bit')}
            {box('时钟及判决阈值', s.level, (level) => patch({ level }), -50, 50, 'V')}
            {box('取样延时', s.delay, (delay) => patch({ delay }), -1e8, 1e8, 'ns')}
            {box('跳过边沿', s.skip, (skip) => patch({ skip }), 0, 1e7, '', true)}
            <Field label="触发方向">
              <Select
                label="触发方向"
                value={+s.fall}
                change={(x) => patch({ fall: !!x })}
                items={[
                  [0, '上升沿'],
                  [1, '下降沿'],
                ]}
              />
            </Field>
          </div>
          {error && (
            <div className="error-text" role="alert">
              {error}
            </div>
          )}
          {measured && table && (
            <>
              <div className="code-read">
                差分最大偏差{' '}
                {short(Math.max(...measured.map((v, i) => Math.abs(v.vp - v.vn - rows[i].diff))) * 1000, 5)}{' '}
                mV{' '}
                {s.bit >= 0 && (
                  <b>判决不一致 {measured.filter((v, i) => v.decision !== rows[i].decision).length} 拍</b>
                )}
              </div>
              <Plot
                lines={[
                  { label: '模型', y: rows.map((v) => v.diff) },
                  { label: '波形', y: measured.map((v) => v.vp - v.vn) },
                ]}
                integerTicks
                x0={1}
                x1={rows.length}
                xLabel="判决拍次"
                yLabel="Vp − Vn (V)"
                points
              />
              <button className="plain" onClick={() => saveCSV('SAR_alignment.csv', [header, ...table])}>
                <Download />
                导出对齐结果
              </button>
            </>
          )}
        </>
      )}
    </Panel>
  )
}
function averageAt(p: Props, i: number) {
  const { a } = p
  const input = (i + 0.5) / a.M
  return strategies.map(([mode]) => {
    const v = switching(a, mode, input, false)
    return { energy: v.energy, error: Math.abs(v.code - i) }
  })
}
export function SwitchPage(p: Props) {
  const { a, patch } = p,
    { c, n } = a
  const [tab, show] = useState('top')
  const cases = useMemo(() => strategies.map(([mode]) => switching(a, mode)), [a])
  const { result, busy, begin, cancel } = useSweep<ReturnType<typeof averageAt>>(
    JSON.stringify({ ...c, input: 0, strategy: '' }),
  )
  const run = () => begin(a.M, (i) => averageAt(p, i))
  const total = result?.rows.length ?? 0
  const stats = useMemo(
    () =>
      strategies.map((_, k) => {
        let energy = 0,
          count = 0,
          peak = 0
        for (const r of result?.rows ?? []) {
          energy += r[k].energy
          peak = Math.max(peak, r[k].error)
          if (r[k].error) count++
        }
        return { energy: energy / total, peak, count }
      }),
    [result, total],
  )
  const idx = strategies.findIndex(([mode]) => mode === c.strategy)
  const { rows, q, code, energy } = cases[idx]
  const headers = [
    'cycle',
    'Vp_V',
    'Vn_V',
    'common_V',
    'delta_V',
    'decision',
    'code',
    'net_fJ',
    'Q0_fC',
    'Qmid_fC',
    'Qref_fC',
    ...c.weights.map((_, i) => 'D' + (i + 1) + '_pn'),
  ]
  const table = rows.map((r, i) => [
    i + 1,
    r.vp,
    r.vn,
    r.cm,
    r.diff,
    r.decision,
    r.code,
    r.energy,
    ...r.charge,
    ...r.state,
  ])
  const cm = rows.map((r) => r.cm)
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['输出码', String(code)],
            ['净供能', short(energy, 3), 'fJ'],
            ['共模峰峰值', short(1000 * (Math.max(...cm) - Math.min(...cm)), 3), 'mV'],
            ['Vref 端电荷', short(q[2], 3), 'fC'],
          ]}
        />
        <Panel
          title="差分顶板轨迹"
          icon={<Activity />}
          action={
            <button className="plain" onClick={() => saveCSV('SAR_switches.csv', [headers, ...table])}>
              <Download />
              逐拍 CSV
            </button>
          }
        >
          <Seg
            items={[
              ['top', '顶板'],
              ['cm', '共模'],
              ['delta', '残差'],
              ['energy', '净供能'],
            ]}
            active={tab}
            set={show}
          />
          <Plot
            lines={
              tab === 'top'
                ? [
                    { label: 'VP', y: rows.map((r) => r.vp) },
                    { label: 'VN', y: rows.map((r) => r.vn) },
                  ]
                : cases.map((v, j) => ({
                    label: strategies[j][1],
                    y: v.rows.map((r) => (tab === 'cm' ? r.cm : tab === 'delta' ? r.diff : r.energy)),
                  }))
            }
            integerTicks
            x0={1}
            x1={n}
            xLabel="判决拍次"
            yLabel={tab === 'energy' ? '累计净供能 (fJ)' : '电压 (V)'}
            points
          />
          <div className="code-read">
            {['GND', 'Vcm', 'Vref'].map((name, k) => (
              <span key={k}>
                {name}　{short(q[k], 4)} fC
              </span>
            ))}
          </div>
          <p className="lab-note">
            由各底板端口的 ΣVΔQ
            计算，含回馈，不含采样、预充、复位、驱动和比较器开销。此页采用瞬时充分建立、零失调与各策略的实际判决，不使用冗余区间居中。
          </p>
        </Panel>
        <Panel
          title="同阵列策略对比"
          icon={<GitCompareArrows />}
          action={
            <button className="button sm" onClick={busy ? cancel : run}>
              {busy ? '停止扫描' : '扫描全码域'}
            </button>
          }
        >
          {busy && <progress value={total} max={a.M} />}
          <div className="scroll-table readings pairs">
            <table>
              <thead>
                <tr>
                  {['策略', '输出码', '单次 fJ', '均值 fJ', '最大码差', '偏差点数'].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {strategies.map(([m, label], k) => (
                  <tr key={m} className={idx === k ? 'read-active' : ''}>
                    <td>
                      <button className="plain" onClick={() => patch({ strategy: m })}>
                        {label}
                      </button>
                    </td>
                    <td data-end="输出码">{cases[k].code}</td>
                    <td data-label="单次 fJ">{metric(cases[k].energy, 3)}</td>
                    <td data-label="均值 fJ">{metric(stats[k].energy, 3)}</td>
                    <td data-label="最大码差">{total ? stats[k].peak : '—'}</td>
                    <td data-label="偏差点数">{total ? stats[k].count : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lab-note">
            已覆盖 {num(total)} / {num(a.M)}{' '}
            个目标码中心。非二进制阵列与首拍直接比较策略未必兼容，比较能耗前请检查输出码差。
          </p>
          {total > 0 && (
            <button
              className="plain"
              onClick={() =>
                saveCSV('SAR_energy.csv', [
                  ['ideal_code', ...strategies.flatMap(([key]) => [key + '_fJ', key + '_abs_error'])],
                  ...result!.rows.map((r, k) => [k, ...r.flatMap((v) => [v.energy, v.error])]),
                ])
              }
            >
              <Download />
              导出能量扫描
            </button>
          )}
        </Panel>
        <Panel title="底板开关状态" icon={<Layers />}>
          <div className="scroll-table">
            <table className="sar-switches">
              <thead>
                <tr>
                  <th>拍</th>
                  <th>结果</th>
                  {c.weights.map((_, i) => (
                    <th key={i}>D{i + 1}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={i}>
                    <td>{i + 1}</td>
                    <td>{r.decision}</td>
                    {r.state.map((v, k) => (
                      <td key={k}>
                        <span className={i === k ? 'is-mark' : ''}>{v}</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="lab-note">
            每格为该拍操作完成后的 P/N 底板。0、M、1 分别代表
            GND、Vref/2、Vref。分半支路显示两位。顶板轨迹取比较前一刻。
          </p>
        </Panel>
        <Alignment rows={rows} />
      </div>
      <div className="tool-controls">
        <Panel title="切换方案" cls="lab-controls">
          <Field label="开关策略">
            <Select<Strategy>
              label="开关策略"
              value={c.strategy}
              items={strategies}
              change={(strategy) => patch({ strategy })}
            />
          </Field>
          {box(
            '输入电平',
            +(c.input * c.vref).toPrecision(10),
            (v) => patch({ input: v / c.vref }),
            0,
            c.vref,
            'V',
          )}
          <p className="lab-note">
            归一化单端输入 x = VIN / Vref。传统与 VCM 试探分别以 2x 和 x 为初始差分值，其他方案从 2x − 1
            开始，单位为 Vref。不同电平偏置和参考域下的理想模型需结合实际输入范围复核。
          </p>
          {c.strategy === 'custom' && (
            <>
              {c.pattern.slice(0, -1).map((v, i) => (
                <Field label={'D' + (i + 1) + ' 后'} key={i}>
                  <Select
                    label={'D' + (i + 1) + ' 动作'}
                    items={patternItems}
                    value={v}
                    change={(next) => patch({ pattern: c.pattern.map((x, j) => (i === j ? next : x)) })}
                  />
                </Field>
              ))}
              <p className="lab-note">每拍选一组动作，判决为 0 时交换两侧。末拍只比较。</p>
            </>
          )}
          <a className="button sm" href="#redundancy">
            查看冗余与时序
            <ArrowRight />
          </a>
        </Panel>
      </div>
    </div>
  )
}

import { compareSar } from '../_build/adc-kernel.mjs'
import { sarLab, sarSettings, sarArray, sarConversion, sarRedundancy } from '../_build/adc-view.mjs'
import { defaultLoop, type LoopConfig } from './nsLoop'
import { useState } from 'react'
import { CircuitBoard, Play, ChartNoAxesCombined } from 'lucide-react'
import { type Analysis, type Source, num, short, metric } from './dsp'
import { prepareTool, Panel, Stats, save, saveCSV, Modal, type Notify } from './ui'
import { Plot } from './charts'
import { DesignTools } from './design'
import { buildSar, checkSar, defaultSar, spectreSar, sarStream, yieldRow, type SarConfig } from './sarCore'
import { type Props, box, useSweep, messageOf } from './sarWidgets'
import { SwitchPage } from './switchPage'
import { CalibrationPage } from './calibrationPage'
import { workbook } from './workbook'

function Settings({ c, commit, close }: { c: SarConfig; commit: (d: SarConfig) => void; close: () => void }) {
  const view = sarSettings({
    c,
    commit,
    close,
    defaults: defaultSar,
    save: (d) =>
      save(
        'SAR_design.json',
        JSON.stringify({ schema: 'adc-sar-1', design: d }, null, 2),
        'application/json',
      ),
    async load(f, replace, warn) {
      try {
        const j = JSON.parse(await f.text())
        if (j.schema !== 'adc-sar-1') throw Error('请选择 SAR_design.json。')
        replace(checkSar(j.design))
      } catch (e) {
        warn(messageOf(e))
      }
    },
  })
  return (
    <Modal title="共享 SAR 设计" usage="design" close={close} wide icon={<CircuitBoard />}>
      {view}
    </Modal>
  )
}

function ArrayPage({ a, patch }: Props) {
  return sarArray(a, patch, () => save('SAR_CDAC.scs', spectreSar(a)))
}
function Conversion({ a, patch, add }: Props) {
  return sarConversion(a, patch, () => add(sarStream(a).source))
}
function Redundancy({ a, patch }: Props) {
  return sarRedundancy(a, patch, compareSar)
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
  const pages: Record<string, React.ComponentType<Props>> = {
    cdac: ArrayPage,
    sar: Conversion,
    switching: SwitchPage,
    redundancy: Redundancy,
    yield: YieldPage,
    calibration: CalibrationPage,
  }
  const Page = pages[id]
  return sarLab({
    id,
    initial: defaultSar(),
    build: buildSar,
    classic: <DesignTools id={id} a={analysis} notify={notify} add={add} />,
    page: (a, patch) => <Page {...{ a, patch, notify, add }} />,
    editor: (c, commit, close) => <Settings {...{ c, commit, close }} />,
    simulate() {
      prepareTool<LoopConfig>('ns-design', defaultLoop, (p) => ({
        ...p,
        shared: true,
        omit: [],
        output: 'nominal',
      }))
      location.hash = 'ns'
    },
  })
}

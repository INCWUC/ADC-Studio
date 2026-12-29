import React, { useEffect, useState, useMemo } from 'react'
import { ArrowRight, Download, Grid2X2, Info } from 'lucide-react'
import { type Notify, prepareTool, useToolState, Panel, Stats, saveCSV } from './ui'
import { ntfSource } from './models'
import { type Source, analyze, num, short, metric } from './dsp'
import { exportPlot } from './spectrum'
import { ntfDesigner } from '../_build/adc-view.mjs'
import { useJob } from './jobs'
import { defaultSar } from './sarCore'
import {
  defaultLoop,
  ntfExperiment,
  gains,
  leaks,
  scanPoints,
  simulateLoop,
  loopArray,
  type ScanRow,
  type LoopConfig,
} from './nsLoop'
import { NsLab, Controls } from './nsLab'
type Props = {
  id: string
  notify: Notify
  add: (s: Source, destination?: string) => void
  current: ReturnType<typeof analyze>
}

function NTF({ notify, add }: Props) {
  return ntfDesigner({
    measure(samples, bits, osr, order) {
      const s = ntfSource(samples, bits, osr, order)
      return analyze(s, s.params)
    },
    add: (a) => add(a.source),
    download: (a) => exportPlot('custom-ntf', a, 'png', notify),
    send(r, bits, osr, stim) {
      prepareTool('ns-design', defaultLoop, () => ntfExperiment(r, bits, osr, stim))
      location.hash = 'ns'
    },
    notify,
  })
}

// The legend and every cell use the same piecewise sRGB scale.
const heatRamp = ['#d8f5f6', '#90dbec', '#509cf1', '#2f66d3', '#253ead']
function heatColor(frac: number) {
  const n = frac * (heatRamp.length - 1)
  const i = Math.min(Math.floor(n), heatRamp.length - 2)
  return {
    backgroundColor: `color-mix(in srgb, ${heatRamp[i + 1]} ${(n - i) * 100}%, ${heatRamp[i]})`,
    color: frac >= 0.688 ? '#fff' : frac > 0.57 ? '#010409' : '#082044',
  }
}
function Sweep({ add }: Props) {
  const [design, set] = useToolState('ns-design', defaultLoop)
  const [sar] = useToolState('sar-lab', defaultSar)
  const fallback = design.loop === 'SAR' || design.loop === 'Custom'
  const p = useMemo<LoopConfig>(() => (fallback ? { ...design, loop: 'CIFF' } : design), [design])
  const a = useMemo(() => loopArray(p, sar), [p, sar])
  const job = useJob()
  const cases = useMemo(() => scanPoints(p, 'grid'), [p])
  const [list, keep] = useState<ScanRow[]>([])
  const [spot, pick] = useState<number>()
  const [again, restart] = useState(0)
  useEffect(() => {
    keep([])
    pick(undefined)
    const timer = window.setTimeout(
      () =>
        job.run({ type: 'loop-scan', mode: 'grid', p, sar }, (m) => {
          if (m.type === 'scan-row') keep((r) => [...r, m.row])
        }),
      90,
    )
    return () => {
      clearTimeout(timer)
      job.cancel()
    }
  }, [p, sar, again])
  const valid = list.flatMap((v) => (!v.error && v.sndr !== undefined ? [v.sndr] : []))
  const high = Math.max(...valid),
    low = Math.min(...valid)
  const best = list.findIndex((v) => !v.error && v.sndr === high)
  const focus = spot ?? Math.max(0, best)
  const c = cases[focus].p
  const selected = list[focus]
  const apply = () => {
    set(c)
    location.hash = 'ns'
  }
  return (
    <div className="lab sar-lab">
      <div className="tool-layout">
        <div className="tool-main">
          <Stats
            items={[
              ['最高有效 SNDR', metric(high), 'dB'],
              ['选中增益 G', metric(c.gain)],
              ['选中泄漏', short(c.leak * 100, 1), '%'],
              ['选中 SNDR', metric(selected?.sndr ?? NaN), 'dB'],
            ]}
          />
          <Panel
            title="SNDR 热力图"
            icon={<Grid2X2 />}
            action={
              <button
                className="plain"
                disabled={!list.length}
                onClick={() =>
                  saveCSV('sweep.csv', [
                    [
                      'loop',
                      'G',
                      'leak',
                      'sndr_dB',
                      'clips',
                      'seed',
                      'fs_Hz',
                      'fin_Hz',
                      'OSR',
                      'n',
                      'limited',
                      'rail',
                      'status',
                    ],
                    ...list.map((v, i) => [
                      p.loop,
                      cases[i].p.gain,
                      cases[i].p.leak,
                      Number.isFinite(v.sndr) ? v.sndr : '',
                      v.clips,
                      p.seed,
                      a.c.fs * 1e6,
                      v.fin,
                      p.osr,
                      p.n,
                      v.limited,
                      v.rail,
                      v.error,
                    ]),
                  ])
                }
              >
                <Download />
                导出 {list.length} 点
              </button>
            }
          >
            <div className="heat-label">环路泄漏 (%)</div>
            <div className="heat-scroll">
              <div className="heat-table">
                {leaks.map((l, k) => (
                  <React.Fragment key={l}>
                    <span>{short(l * 100, 1)}</span>
                    {gains.map((g, j) => {
                      const i = k * gains.length + j,
                        cell = list[i]
                      const good = cell && !cell.error
                      const frac = good ? (cell.sndr! - low) / (high - low || 1) : 0
                      return (
                        <button
                          key={j}
                          disabled={!cell}
                          onClick={() => pick(i)}
                          className={focus === i ? 'active' : ''}
                          aria-pressed={focus === i}
                          aria-label={'增益 ' + metric(g) + ' 泄漏 ' + short(l * 100) + '%'}
                          title={
                            cell?.error ||
                            (cell ? 'G = ' + metric(g) + ' · ' + metric(cell.sndr!) + ' dB' : '等待计算')
                          }
                          style={
                            good
                              ? heatColor(frac)
                              : cell
                                ? { color: 'var(--red)', backgroundColor: 'var(--blush)' }
                                : undefined
                          }
                        >
                          {cell ? (good ? metric(cell.sndr!, 1) : '—') : '·'}
                        </button>
                      )
                    })}
                  </React.Fragment>
                ))}
                <span />
                {gains.map((g) => (
                  <span key={g}>{metric(g)}</span>
                ))}
              </div>
            </div>
            <div className="heat-foot">{p.loop === 'Hybrid' ? 'EF ' : ''}反馈增益 G</div>
            <div className="inline-actions">
              <div className="gradient-key">
                {metric(low, 1)}
                <div style={{ background: 'linear-gradient(to right, ' + heatRamp.join(',') + ')' }} />
                {metric(high, 1)} dB
              </div>
              <button className="button sm" disabled={best < 0} onClick={() => pick(best)}>
                定位最佳点
              </button>
            </div>
            <div className="lab-actions">
              <span className="lab-note">
                已完成 {list.length} / {cases.length}　有效 {valid.length} 组
              </span>
              {job.busy ? (
                <button className="plain" onClick={job.cancel}>
                  停止扫描
                </button>
              ) : (
                list.length < cases.length && (
                  <button className="plain" onClick={() => restart((n) => n + 1)}>
                    重新扫描
                  </button>
                )
              )}
            </div>
            {job.busy && <progress max={cases.length} value={list.length} />}
            {job.error && (
              <div className="error-text" role="alert">
                {job.error}
              </div>
            )}
          </Panel>
          <div className="card studio-actions">
            <span>
              G = {metric(c.gain)} · 泄漏 {short(c.leak * 100, 1)}% ·{' '}
              {selected ? selected.error || metric(selected.sndr!) + ' dB' : '等待计算'}
            </span>
            <div className="lab-actions">
              <button className="button sm" onClick={apply} disabled={selected?.sndr === undefined}>
                应用到闭环
              </button>
              <button
                className="button primary sm"
                disabled={selected?.sndr === undefined}
                onClick={() => add(simulateLoop(c, sar).source)}
              >
                查看所选频谱
                <ArrowRight />
              </button>
            </div>
          </div>
          <div className="hint">
            <Info />
            <div>
              {fallback && <p>原架构没有可扫的增益与泄漏，当前用一阶 CIFF 预览。</p>}
              使用架构仿真的 {num(p.n)} 点、{p.win}{' '}
              窗和同一随机种子。修改右侧设置会同步实验室，点击「应用到闭环」后更新增益与泄漏。越界、限幅或无法计算的点不参与排序。
            </div>
          </div>
        </div>
        <Controls
          p={p}
          a={a}
          patch={(x) => {
            set({ ...p, ...x })
            pick(undefined)
          }}
          noise={false}
          sweep
        />
      </div>
    </div>
  )
}
export function StudioTools(p: Props) {
  if (p.id === 'ntf') return <NTF {...p} />
  if (p.id === 'sweep') return <Sweep {...p} />
  return <NsLab {...p} noise={p.id === 'error'} />
}

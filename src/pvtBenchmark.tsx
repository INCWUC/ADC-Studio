import { useState } from 'react'
import { ChartScatter } from 'lucide-react'
import { hz, metric } from './dsp'
import { rate } from './survey'
import { Modal, Seg, useToolState } from './ui'
import {
  appendDesigns,
  designError,
  designList,
  emptyBenchmark,
  maxDesigns,
  type DesignPoint,
} from './benchmark'
import { openBenchmark } from './benchmarkView'

export function PVTBenchmark({ points, close }: { points: DesignPoint[]; close: () => void }) {
  const [bench] = useToolState('map-benchmark', emptyBenchmark)
  const existing = designList(bench).length
  const [mode, choose] = useState<'append' | 'replace'>('append')
  const [ref, focus] = useState(0)
  const [power, setPower] = useState(() => points.map(() => ''))
  const count = (mode === 'append' ? existing : 0) + points.length
  const group = points.map((point, i) => {
    const raw = power[i].trim()
    return {
      ...point,
      power: !raw ? null : /^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(raw) ? Number(raw) / 1000 : NaN,
    }
  })
  const error = group.map(designError).findIndex(Boolean)
  const issue =
    count > maxDesigns
      ? '追加后超过 6 个设计点，请减少勾选数量或选择「替换整组」。'
      : error >= 0
        ? '工况 ' + (error + 1) + ' · ' + designError(group[error])
        : ''
  const submit = () => {
    if (issue) return
    const start = mode === 'append' ? bench : { ...emptyBenchmark, factor: bench.factor }
    const result = appendDesigns(start, group, ref)
    close()
    openBenchmark({ ...result, view: 'zoom' })
  }
  return (
    <Modal title="工况对标" usage="pvtBenchmark" icon={<ChartScatter />} close={close} wide>
      <div className="corner-compare">
        <div className="corner-info">
          <b>已选 {points.length} 个工况</b>
          <span>
            {rate(points[0].fs)} · 带宽 {hz(points[0].bw)}
          </span>
        </div>
        {existing > 0 && (
          <>
            <div className="corner-mode">
              <span>地图已有 {existing} 个设计点</span>
              <Seg
                active={mode}
                set={choose}
                small
                items={[
                  ['append', '追加'],
                  ['replace', '替换整组'],
                ]}
              />
            </div>
            {mode === 'replace' && (
              <p className="corner-alert">确认后将移除原有 {existing} 个设计点。请先保存需要保留的工程。</p>
            )}
          </>
        )}
        <div className="corner-rows">
          <div className="corner-head">
            <span>基准与工况</span>
            <span>SNDR</span>
            <span>功耗 (mW)</span>
          </div>
          {group.map((d, i) => (
            <div key={i} className={'corner-row' + (ref === i ? ' chosen' : '')}>
              <label>
                <input
                  type="radio"
                  name="reference"
                  aria-label={'基准工况 ' + (i + 1) + ' ' + d.name}
                  checked={ref === i}
                  onChange={() => focus(i)}
                />
                <span>
                  {d.name}
                  {d.review && <em>需复核</em>}
                </span>
              </label>
              <b>{metric(d.sndr)} dB</b>
              <input
                className="text-field"
                aria-label={'工况 ' + (i + 1) + ' 功耗'}
                aria-invalid={!!designError(d)}
                placeholder="可留空"
                inputMode="decimal"
                value={power[i]}
                onChange={(e) => setPower(power.map((v, j) => (i === j ? e.target.value : v)))}
              />
            </div>
          ))}
        </div>
        {issue && (
          <div className="design-error" role="alert">
            {issue}
          </div>
        )}
        <p className="small-note">
          选中一行作为基准。带入本次运行的指标和工况标签，功耗由你填写。地图仍使用原有的文献筛选条件。
        </p>
        <div className="dialog-foot">
          <button className="button" onClick={close}>
            取消
          </button>
          <button className="button primary" disabled={!!issue} onClick={submit}>
            {mode === 'replace' ? '确认替换整组' : '添加到地图'}
          </button>
        </div>
      </div>
    </Modal>
  )
}

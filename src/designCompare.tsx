import { type CSSProperties } from 'react'
import { Download, GitCompareArrows, PenLine } from 'lucide-react'
import { IconBtn, saveCSV } from './ui'
import { hz } from './dsp'
import { rate } from './survey'
import {
  designList,
  designLetter,
  designIndex,
  designTable,
  selectDesign,
  difference,
  reading,
  sourceLabel,
  performanceOf,
  axes,
  type Benchmark,
  type Axis,
} from './benchmark'
import { pointInk } from './mapPlot'

const slotStyle = (index: number) => ({ '--point-ink': pointInk[index] }) as CSSProperties
const axisNames = { sndr: 'SNDR', power: '功耗', walden: 'Walden', schreier: 'Schreier' }
export function PointStrip({
  bench,
  axis,
  status,
  select,
}: {
  bench: Benchmark
  axis: Axis
  status: string[]
  select: (i: number) => void
}) {
  const points = designList(bench)
  const ref = designIndex(bench)
  return (
    <div
      className="point-strip"
      role="group"
      aria-label="选择基准设计"
      style={{ '--point-count': points.length } as CSSProperties}
    >
      {points.map((d, i) => {
        const value = reading(performanceOf(d)[axis], axis)
        const name = designLetter(i) + ' · ' + d.name
        return (
          <button
            key={i}
            className="point-chip"
            aria-label={'以 ' + designLetter(i) + ' ' + d.name + ' 为基准'}
            aria-pressed={i === ref}
            style={slotStyle(i)}
            title={name + ' · ' + value + (status[i] ? ' · ' + status[i] : '')}
            onClick={() => select(i)}
          >
            <i>{designLetter(i)}</i>
            <span>
              <strong>{d.name}</strong>
              <small>
                {status[i] || value}
                {d.review ? ' · 需复核' : ''}
              </small>
            </span>
          </button>
        )
      })}
    </div>
  )
}
export function DesignCompare({
  bench,
  update,
  edit,
}: {
  bench: Benchmark
  update: (b: Benchmark) => void
  edit: (index: number) => void
}) {
  const points = designList(bench),
    ref = designIndex(bench)
  const base = performanceOf(points[ref])
  return (
    <section className="card design-compare">
      <header>
        <h3>
          <GitCompareArrows />
          设计对比 <span>{points.length} / 6</span>
        </h3>
        <button className="plain" onClick={() => saveCSV('ADC_designs.csv', designTable(bench))}>
          <Download />
          导出设计 CSV
        </button>
      </header>
      <div className="point-table" role="table" aria-label="设计指标对比">
        <div role="row" className="point-head">
          <span role="columnheader">设计点</span>
          <span role="columnheader">采样率 / 带宽</span>
          {axes.map((k) => (
            <span role="columnheader" key={k}>
              {axisNames[k]}
            </span>
          ))}
          <span role="columnheader">编辑</span>
        </div>
        {points.map((p, i) => {
          const m = performanceOf(p)
          const mark = designLetter(i)
          return (
            <div key={i} role="row" className={'point-row' + (i === ref ? ' ref' : '')} style={slotStyle(i)}>
              <div role="rowheader">
                <button
                  aria-label={'设为基准 ' + mark}
                  aria-pressed={i === ref}
                  onClick={() => update(selectDesign(bench, i))}
                >
                  <i>{mark}</i>
                  <span>
                    <b>{p.name}</b>
                    <small>
                      {i === ref ? '基准 · ' : ''}
                      {sourceLabel[p.source]}
                      {p.review ? ' · 需复核' : ''}
                    </small>
                  </span>
                </button>
              </div>
              <div role="cell" className="point-frequency">
                <span>{rate(p.fs)}</span>
                <small>{hz(p.bw)}</small>
              </div>
              {axes.map((k) => (
                <div key={k} role="cell" className="point-number" data-label={axisNames[k]}>
                  <b>{reading(m[k], k)}</b>
                  <small>{i === ref ? '基准' : difference(m[k], base[k], k)}</small>
                </div>
              ))}
              <div role="cell">
                <IconBtn label={'编辑设计 ' + mark} action={() => edit(i)}>
                  <PenLine />
                </IconBtn>
              </div>
            </div>
          )
        })}
      </div>
      <p>
        点名称切换基准。下排读数相对 {designLetter(ref)}，SNDR 与 Schreier 为差值，功耗与 Walden
        为倍率。横线表示缺少数据。
      </p>
    </section>
  )
}

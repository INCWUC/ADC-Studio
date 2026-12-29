import { useState } from 'react'
import { Crosshair, RefreshCw, Trash2 } from 'lucide-react'
import { hz, metric, type Analysis } from './dsp'
import { Field, Modal, Select, Seg, prepareTool, useToolState } from './ui'
import { rate, units, type Paper } from './survey'
import {
  axisLabels,
  appendDesigns,
  designList,
  designIndex,
  editDesignPoint,
  maxDesigns,
  designLetter,
  designError,
  difference,
  distribution,
  emptyBenchmark,
  factors,
  performanceOf,
  reading,
  sourceLabel,
  spectrumPoint,
  type Axis,
  type Benchmark,
  type DesignPoint,
} from './benchmark'

type Numeric = 'fs' | 'bw' | 'power'
const measures = {
  fs: { title: '设计采样率', units: units('fs'), base: 1 },
  bw: { title: '设计带宽', units: units('bw'), base: 1 },
  power: { title: '设计功耗', units: ['nW', 'µW', 'mW', 'W'], base: 1e-9 },
}
const parse = (text: string) =>
  /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim()) ? Number(text) : NaN
const printable = (n: number) => (Number.isFinite(n) ? String(+n.toPrecision(13)) : '')
function valueBox(key: Numeric, n: number | null) {
  const base = measures[key].base
  const unit =
    n === null || !Number.isFinite(n)
      ? 2
      : Math.max(0, Math.min(3, Math.floor(Math.log10(n / base) / 3 + 1e-12)))
  return { unit, text: n === null ? '' : printable(n / (base * 1000 ** unit)) }
}
function editorState(d: DesignPoint) {
  return {
    name: d.name,
    fs: valueBox('fs', d.fs),
    bw: valueBox('bw', d.bw),
    power: valueBox('power', d.power),
    sndr: d.source === 'manual' ? printable(d.sndr) : Number.isFinite(d.sndr) ? metric(d.sndr, 4) : '',
    point: d,
  }
}
export function BenchmarkShortcut({ a, dirty }: { a: Analysis; dirty: boolean }) {
  const [open, toggle] = useState(false)
  return (
    <>
      <button
        className="plain check-frames benchmark-jump"
        disabled={dirty}
        title={dirty ? '请先应用 FFT 设置' : '将已应用的 FFT 结果标到性能地图'}
        aria-haspopup="dialog"
        onClick={() => toggle(true)}
      >
        <Crosshair />
        设计对标
      </button>
      {open && <SendToMap a={a} close={() => toggle(false)} />}
    </>
  )
}
export function openBenchmark(bench: Benchmark) {
  prepareTool<Benchmark>(
    'map-benchmark',
    () => emptyBenchmark,
    () => bench,
  )
  prepareTool(
    'map-page',
    () => 1,
    () => 1,
  )
  prepareTool(
    'map-sort',
    () => 'year',
    () => 'nearest',
  )
  prepareTool(
    'map-y',
    () => 'sndr',
    () => 'sndr',
  )
  location.hash = 'map'
}
function SendToMap({ a, close }: { a: Analysis; close: () => void }) {
  const [bench] = useToolState('map-benchmark', emptyBenchmark)
  const count = designList(bench).length
  const send = (point: DesignPoint, append: boolean) => {
    const next =
      bench.design && !append
        ? editDesignPoint(bench, designIndex(bench), point)
        : appendDesigns(bench, [point], 0)
    close()
    openBenchmark({ ...next, view: 'zoom' })
  }
  return (
    <DesignEditor
      a={a}
      current={null}
      replacing={bench.design?.name}
      suggested={count ? '设计 ' + designLetter(count < maxDesigns ? count : designIndex(bench)) : undefined}
      close={close}
      append={bench.design && count < maxDesigns ? (point) => send(point, true) : undefined}
      apply={(point) => {
        if (point) send(point, false)
      }}
    />
  )
}
export function DesignEditor({
  a,
  current,
  apply,
  close,
  replacing,
  suggested,
  append,
}: {
  a: Analysis
  current: DesignPoint | null
  apply: (d: DesignPoint | null) => void
  close: () => void
  replacing?: string
  suggested?: string
  append?: (d: DesignPoint) => void
}) {
  const spectrum = spectrumPoint(a)
  if (suggested) spectrum.name = suggested
  const issue = designError(spectrum)
  const [draft, set] = useState(() =>
    editorState(current ?? (issue ? { ...spectrum, source: 'manual', fin: null } : spectrum)),
  )
  // Retain canonical SI values separately from the displayed text. A change
  // to any one field must not round the untouched measurements.
  const { point } = draft
  const manual = point.source === 'manual'
  const design = { ...point, name: draft.name.trim() }
  const error = designError(design)
  const values = error ? null : performanceOf(design)
  const markManual: DesignPoint = { ...point, source: 'manual', fin: null, review: undefined }
  const measure = (key: Numeric) => {
    const spec = measures[key],
      box = draft[key]
    return (
      <Field label={spec.title + (key === 'power' ? '（可选）' : '')}>
        <div className="design-value">
          <input
            aria-label={spec.title}
            inputMode="decimal"
            value={box.text}
            placeholder={key === 'power' ? '未知可留空' : '输入数值'}
            onChange={(e) =>
              set({
                ...draft,
                [key]: { ...box, text: e.target.value },
                point: {
                  ...(key === 'power' ? point : markManual),
                  [key]:
                    key === 'power' && !e.target.value.trim()
                      ? null
                      : +(parse(e.target.value) * spec.base * 1000 ** box.unit).toPrecision(15),
                },
              })
            }
          />
          <Select
            label={spec.title + '单位'}
            value={box.unit}
            items={spec.units.map((v, i) => [i, v] as [number, string])}
            change={(unit) => {
              const n = point[key]
              set({
                ...draft,
                [key]: {
                  unit,
                  text:
                    n !== null && Number.isFinite(n) ? printable(n / (spec.base * 1000 ** unit)) : box.text,
                },
              })
            }}
          />
        </div>
      </Field>
    )
  }
  return (
    <Modal title="我的 ADC" icon={<Crosshair />} close={close} usage="benchmark">
      <form
        className="design-editor"
        onSubmit={(e) => {
          e.preventDefault()
          if (!error) {
            if (append) append(design)
            else apply(design)
          }
        }}
      >
        <div className="design-source">
          <div>
            <strong>
              {sourceLabel[point.source]}
              {point.review ? ' · 需复核' : ''}
            </strong>
            <span>
              {manual
                ? '填写同一设计工作点的指标。'
                : '已应用的分析结果' + (point.fin !== null ? ' · 输入 ' + hz(point.fin) : '')}
            </span>
          </div>
          <button
            type="button"
            className="button sm"
            disabled={!!issue}
            title={issue || '重新读取采样率、带宽和 SNDR，清空功耗'}
            onClick={() => set(editorState({ ...spectrum, name: draft.name || spectrum.name }))}
          >
            <RefreshCw />
            读取当前 FFT
          </button>
        </div>
        {issue && <p className="small-note">当前 FFT 无法读取。{issue} 可手动填写。</p>}
        {replacing && (
          <p className="small-note design-replace">
            当前基准为「{replacing}」。
            {append
              ? '可保留原设计并新增一个点，或只替换当前基准。'
              : '已达 6 个设计点，可替换基准或回到地图移除一个点。'}
          </p>
        )}
        <Field label="设计名称">
          <input
            className="text-field"
            aria-label="设计名称"
            maxLength={32}
            value={draft.name}
            onChange={(e) => set({ ...draft, name: e.target.value })}
          />
        </Field>
        <div className="design-grid">
          {measure('fs')}
          {measure('bw')}
          <Field label="设计 SNDR">
            <label className="numberbox">
              <input
                aria-label="设计 SNDR"
                inputMode="decimal"
                value={draft.sndr}
                onChange={(e) =>
                  set({
                    ...draft,
                    sndr: e.target.value,
                    point: { ...markManual, sndr: parse(e.target.value) },
                  })
                }
              />
              <span>dB</span>
            </label>
          </Field>
          {measure('power')}
        </div>
        {error ? (
          <div role="alert" className="design-error">
            {error}
          </div>
        ) : (
          <div className="design-fom">
            <div>
              <span>OSR</span>
              <b>{metric(design.fs / (2 * design.bw))}</b>
            </div>
            <div>
              <span>Walden</span>
              <b>{reading(values!.walden, 'walden')}</b>
            </div>
            <div>
              <span>Schreier</span>
              <b>{reading(values!.schreier, 'schreier')}</b>
            </div>
          </div>
        )}
        <p className="small-note">
          可直接改写 FFT 数值，修改后标为手动输入。功耗请填同一工况的总功耗，留空时只在 SNDR 图中标出设计点。
        </p>
        <div className="dialog-foot">
          {current && (
            <button className="plain remove-design" type="button" onClick={() => apply(null)}>
              <Trash2 />
              移除设计点
            </button>
          )}
          <button type="button" className="button" onClick={close}>
            取消
          </button>
          {append && (
            <button type="button" className="button" disabled={!!error} onClick={() => apply(design)}>
              替换并查看
            </button>
          )}
          <button className="button primary" disabled={!!error} type="submit">
            {append ? '保留并新增' : replacing ? '替换并查看' : current ? '更新设计点' : '添加到地图'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function DesignSummary({
  bench,
  peers,
  axis,
  update,
  edit,
}: {
  bench: Benchmark
  peers: Paper[]
  axis: Axis
  update: (value: Benchmark) => void
  edit: () => void
}) {
  const d = bench.design!
  const { median, count } = distribution(peers, axis)
  const mine = performanceOf(d)[axis]
  const label = axis === 'sndr' ? 'SNDR' : axisLabels[axis].split(' ')[0]
  return (
    <div className="design-summary">
      <div className="design-name">
        <strong title={d.name}>
          <i aria-hidden="true" />
          {bench.group ? '基准 ' + designLetter(designIndex(bench)) + ' · ' : ''}
          {d.name}
        </strong>
        <span>
          {sourceLabel[d.source]}
          {d.review ? ' · 需复核' : ''} · {rate(d.fs)} · {hz(d.bw)}
        </span>
      </div>
      <div className="design-stat" data-bench="mine">
        <span>设计 {label}</span>
        {mine === null ? (
          <button className="plain" onClick={edit}>
            补填功耗
          </button>
        ) : (
          <b>{reading(mine, axis)}</b>
        )}
      </div>
      <div className="design-stat" data-bench="median">
        <span>中位数 · {count} 条</span>
        <b>{reading(median, axis)}</b>
      </div>
      <div className="design-stat" data-bench="delta">
        <span>{axis === 'power' || axis === 'walden' ? '设计 / 中位数' : '设计 − 中位数'}</span>
        <b>{difference(mine, median, axis)}</b>
      </div>
      <div className="peer-controls">
        <Seg<Benchmark['view']>
          small
          active={bench.view}
          set={(view) => update({ ...bench, view })}
          items={[
            ['all', '总览'],
            ['near', '相近'],
            ['zoom', '放大'],
          ]}
        />
        <Select
          label="相近工况范围"
          items={factors.map((f) => [f, f + ' 倍内'] as [number, string])}
          value={bench.factor}
          change={(factor) => update({ ...bench, factor })}
        />
      </div>
    </div>
  )
}

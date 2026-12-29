import * as engine from '../_build/adc-kernel.mjs'
import { useState, useMemo } from 'react'
import {
  ArrowRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  GitCompareArrows,
  Info,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react'
import { type Analysis, metric, hz, short } from './dsp'
import { adcFom } from './models'
import { Plot } from './charts'
import {
  useToolState,
  Field,
  IconBtn,
  Modal,
  NumberBox,
  Panel,
  Seg,
  Select,
  Stats,
  saveCSV,
  type Notify,
} from './ui'
import data from '../data/survey.json'
import { ArticleDialog, Bibliography } from './bibliography'
import { matcher, publications, type Publication } from './literature'
import {
  papers,
  families,
  color,
  displayFamily,
  emptyRanges,
  interval,
  rate,
  type Family,
  type Paper,
} from './survey'
import { FamilyFilters, RangeFilters, Scatter } from './surveyMap'
import { DesignCompare } from './designCompare'
import {
  designList,
  designLetter,
  designIndex,
  editDesignPoint,
  appendDesigns,
  emptyBenchmark,
  neighbors,
  proximity,
  difference,
  reading,
  type Benchmark,
  type DesignPoint,
} from './benchmark'
import { DesignEditor } from './benchmarkView'

type Props = { id: string; selected: number[]; choose: (x: number[]) => void; a: Analysis; notify: Notify }
const mw = (value: number | null) => reading(value, 'power')
const fields: [string, (p: Paper) => string][] = [
  ['会议与年份', (p) => p.venue + ' ' + p.year + ' · ' + p.id],
  ['架构标签', (p) => p.arch || '—'],
  ['带宽 (fsnyq/2)', (p) => (p.bw ? hz(p.bw) : '—')],
  ['采样速度', (p) => (p.fs ? rate(p.fs) : '—')],
  ['OSR', (p) => (p.osr ? short(p.osr, 3) : '—')],
  ['SNDR HF', (p) => (p.sndr != null ? metric(p.sndr) + ' dB' : '—')],
  ['SNDR LF', (p) => (p.lf != null ? metric(p.lf) + ' dB' : '—')],
  ['功耗', (p) => mw(p.power)],
  ['Walden FoM', (p) => (p.walden ? short(p.walden) + ' fJ/step' : '—')],
  ['Schreier FoM', (p) => (p.schreier ? metric(p.schreier) + ' dB' : '—')],
]
const doiLink = (p: Paper) => (p.doi ? 'https://doi.org/' + encodeURI(p.doi) : '')
const archive = 'https://github.com/bmurmann/ADC-survey'
function Credit() {
  return (
    <div className="credit">
      <div>
        <BookOpen />
        <a href={archive} rel="noreferrer" target="_blank">
          B. Murmann, ADC Performance Survey 1997–2026 <ExternalLink />
        </a>
      </div>
      <p>
        ISSCC 与 VLSI，修订版 2026-08-01。共 {papers.length} 条记录，可能包含同篇论文的不同工作点。带宽取
        fsnyq / 2，HF、LF 分列。FoM 沿用原表 HF 字段，部分使用替代性能值。空值为未收录或无有效值。
      </p>
      <p>
        架构按原表标签筛选，混合架构可对应多个类型，每个工作点只计一次。SS 指单斜率，ΣΔ 包含 SDCT、SDSC 和
        SDDT。 NS-SAR 由标题与架构字段辅助识别，可能包含使用此类量化器的设计。引用前请核对论文。
      </p>
    </div>
  )
}
function download(p: Paper[]) {
  const corrected = p.some((k) => data[k.index].doi !== k.doi)
  saveCSV('ADC_Survey_selection.csv', [
    [
      'Reference',
      'Year',
      'ID',
      'Paper',
      'Authors',
      'DOI',
      'Architecture',
      'fsnyq/2_Hz',
      'fs_Hz',
      'OSR',
      'SNDR_hf_dB',
      'SNDR_lf_dB',
      'Power_W',
      'Walden_fJ_per_step',
      'Schreier_dB',
      'Data source',
      ...(corrected ? ['Original DOI (when different)'] : []),
    ],
    ...p.map((k) => [
      k.venue,
      k.year,
      k.id,
      k.title,
      k.authors,
      k.doi,
      k.arch,
      k.bw,
      k.fs,
      k.osr,
      k.sndr,
      k.lf,
      k.power,
      k.walden,
      k.schreier,
      'B. Murmann, ADC Performance Survey 1997-2026, ' + archive,
      ...(corrected ? [data[k.index].doi !== k.doi ? data[k.index].doi : ''] : []),
    ]),
  ])
}
function FoM({ a }: { a: Analysis }) {
  const init = { sndr: 78, bw: 100, power: 85 }
  const [p, set] = useToolState('fom', init)
  const { bits, walden, schreier } = adcFom(p.sndr, p.bw * 1e3, p.power * 1e-6)
  const [axis, which] = useState('S')
  const y = Array.from({ length: 241 }, (_, i) => {
    const f = adcFom(p.sndr, p.bw * 1e3, p.power * 1e-6 * 10 ** (i / 120 - 1))
    return axis === 'S' ? f.schreier : f.walden
  })
  return (
    <div className="tool-layout">
      <div className="tool-main">
        <Stats
          items={[
            ['Walden FoM', short(walden, 4), 'fJ/step'],
            ['Schreier FoM', metric(schreier), 'dB'],
            ['ENOB', metric(bits), 'bit'],
            ['等效采样率', hz(2 * p.bw * 1e3)],
          ]}
        />
        <Panel
          title="功耗对 FoM 的影响"
          action={
            <Seg
              items={[
                ['S', 'Schreier'],
                ['W', 'Walden'],
              ]}
              active={axis}
              set={which}
            />
          }
        >
          <Plot
            lines={[{ y, label: axis === 'S' ? 'Schreier' : 'Walden' }]}
            xLabel="功耗 (µW · 对数)"
            yLabel={axis === 'S' ? 'dB' : 'fJ/step'}
            x0={Math.log10(p.power) - 1}
            x1={Math.log10(p.power) + 1}
            log
          />
        </Panel>
        <Panel title="计算口径" icon={<Info />}>
          <div className="card-text">
            <p>ENOB = (SNDR − 1.76) / 6.02</p>
            <p>Walden = P / (2 × BW × 2ᴱᴺᴼᴮ)，越低越好。</p>
            <p>Schreier = SNDR + 10 log₁₀(BW / P)，越高越好。</p>
            <p>
              公式中带宽使用 Hz，功耗使用 W。这里使用 SNDR 口径，过采样时采用有效采样率 2 ×
              BW。与其他论文比较前请核对功耗边界及使用的是 DR 还是 SNDR。
            </p>
          </div>
        </Panel>
      </div>
      <div className="tool-controls">
        <Panel title="性能参数" icon={<SlidersHorizontal />} reset={() => set(init)}>
          <Field label="信噪失真比">
            <NumberBox
              label="信噪失真比"
              value={p.sndr}
              unit="dB"
              min={-100}
              max={220}
              change={(sndr) => set({ ...p, sndr })}
            />
          </Field>
          <Field label="有效带宽">
            <NumberBox
              label="有效带宽"
              value={p.bw}
              unit="kHz"
              min={1e-10}
              change={(bw) => set({ ...p, bw })}
            />
          </Field>
          <Field label="总功耗">
            <NumberBox
              label="总功耗"
              value={p.power}
              unit="µW"
              min={1e-8}
              change={(power) => set({ ...p, power })}
            />
          </Field>
          <button
            className="button primary full-btn"
            disabled={!Number.isFinite(a.sndr)}
            onClick={() => set({ ...p, sndr: +a.sndr.toFixed(3), bw: a.p.fs / 2 / a.p.osr / 1000 })}
          >
            读取当前频谱指标
          </button>
          <p className="small-note">读取 SNDR 和分析带宽，功耗需要单独填写。</p>
        </Panel>
      </div>
    </div>
  )
}

function Collection({ id, selected, choose, notify, a }: Props) {
  const [q, search] = useToolState(id + '-query', ''),
    [types, filter] = useToolState<Family[]>(id + '-types', []),
    [all, setAll] = useToolState(id + '-all-types', false),
    [ranges, setRanges] = useToolState(id + '-ranges', emptyRanges),
    [venue, meeting] = useToolState(id + '-venue', 'all'),
    [since, year] = useToolState(id + '-year', 1997)
  const [focus, detail] = useState<Paper | null>(null),
    [page, flip] = useToolState(id + '-page', 1),
    [sort, by] = useToolState(id + '-sort', 'year')
  const library = id === 'library'
  const map = id === 'map'
  const [editor, editDesign] = useState<number | null>(null)
  const [comparison, setBench] = useToolState<Benchmark>('map-benchmark', emptyBenchmark)
  const bench = map ? comparison : emptyBenchmark
  const { design, factor } = bench
  const points = designList(bench)
  const nearby = bench.view !== 'all'
  const updateBench = (next: Benchmark) => {
    setBench(next)
    flip(1)
  }
  const setDesign = (point: DesignPoint | null) => {
    if (editor === null) return
    if (editor === points.length && point) {
      const next = appendDesigns(bench, [point])
      // A new alternative might be far outside the previous local window.
      updateBench(design && next.view === 'zoom' ? { ...next, view: 'near' } : next)
      if (!design) by('nearest')
    } else {
      const next = editDesignPoint(bench, editor, point)
      updateBench(next)
      if (!next.design && sort === 'nearest') by('year')
    }
    editDesign(null)
  }
  const [source, setSource] = useToolState('library-source', 'topic')
  const topic = library && source === 'topic'
  const [article, openArticle] = useState<Publication | null>(null)
  const [articlePage, turn] = useToolState('library-topic-page', 1)
  const openPoint = (index: number) => {
    openArticle(null)
    detail(papers[index])
  }
  const query = (value: string) => {
    search(value)
    flip(1)
    if (library) turn(1)
  }
  const { records, entries } = useMemo(() => {
    const match = matcher(q)
    return {
      records: papers.filter((p) => match(p.text)),
      entries: library ? publications.filter((d) => match(d.text)) : [],
    }
  }, [q, library])
  const matching = useMemo(() => {
    const speed = interval(ranges.fs),
      bandwidth = interval(ranges.bw)
    if (speed.error || bandwidth.error) return []
    const filter = {
      types,
      all,
      venue,
      since,
      fsLow: speed.low,
      fsHigh: speed.high,
      bwLow: bandwidth.low,
      bwHigh: bandwidth.high,
    }
    return records.filter((p) => engine.matchesResearch(p, filter))
  }, [records, types, all, ranges, venue, since])
  const peers = useMemo(() => (design ? neighbors(matching, design, factor) : []), [matching, design, factor])
  const list = useMemo(() => {
    if (sort === 'nearest' && design) return nearby ? peers : neighbors(matching, design, Infinity)
    const nearSet = nearby ? new Set(peers) : null
    const filtered = nearSet ? matching.filter((p) => nearSet.has(p)) : matching.slice()
    if (sort === 'sndr') filtered.sort((a, b) => (b.sndr ?? -1) - (a.sndr ?? -1))
    if (sort === 'power') filtered.sort((a, b) => (a.power ?? Infinity) - (b.power ?? Infinity))
    if (sort === 'fs') filtered.sort((a, b) => (b.fs ?? 0) - (a.fs ?? 0))
    if (sort === 'bw') filtered.sort((a, b) => (b.bw ?? 0) - (a.bw ?? 0))
    if (sort === 'schreier') filtered.sort((a, b) => (b.schreier ?? 0) - (a.schreier ?? 0))
    return filtered
  }, [matching, peers, nearby, design, sort])
  const selectTypes = (v: Family[]) => {
    filter(v)
    if (v.length < 2) setAll(false)
    flip(1)
  }
  const toggle = (idx: number) => {
    if (selected.includes(idx)) {
      choose(selected.filter((v) => v !== idx))
      return
    }
    if (selected.length >= 4) {
      notify('最多比较 4 条记录，请先移除一条')
      return
    }
    choose([...selected, idx])
  }
  const action = (p: Paper) => {
    const on = selected.includes(p.index)
    return (
      <button
        className={'add-paper' + (on ? ' on' : '')}
        aria-label={(on ? '移除对比 ' : '加入对比 ') + p.title}
        onClick={() => toggle(p.index)}
      >
        {on ? <Check /> : <Plus />}
        {on ? '已选' : '对比'}
      </button>
    )
  }
  const rows = 10,
    max = Math.max(Math.ceil(list.length / rows), 1),
    start = (page - 1) * rows
  const compare = id === 'compare'
  const has = selected.length > 0
  const selection = selected.map((idx) => papers[idx])
  const reset = () => {
    search('')
    meeting('all')
    filter([])
    setAll(false)
    setRanges(emptyRanges)
    if (map && design) updateBench({ ...bench, view: 'all' })
    year(1997)
    flip(1)
    by('year')
  }
  return (
    <div className="stack" data-manual-view={library ? source : undefined}>
      {compare && (
        <Panel
          title={'已选 ' + selected.length + ' / 4'}
          icon={<GitCompareArrows />}
          action={
            <div className="inline-actions">
              <button className="plain" disabled={!has} onClick={() => choose([])}>
                <Trash2 />
                清空
              </button>
              <button className="button sm" disabled={!has} onClick={() => download(selection)}>
                <Download />
                导出对比
              </button>
            </div>
          }
        >
          {has ? (
            <div className="scroll-table tabular">
              <table className="comparison">
                <thead>
                  <tr>
                    <th>指标</th>
                    {selection.map((p) => (
                      <th key={p.index}>
                        <div>
                          <b>
                            {p.venue} {p.year}
                          </b>
                          <IconBtn label="移除" action={() => toggle(p.index)}>
                            <X />
                          </IconBtn>
                        </div>
                        <button title={p.title} onClick={() => detail(p)}>
                          {p.title}
                        </button>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {fields.map(([k, f]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      {selection.map((p) => (
                        <td key={p.index}>{f(p)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="compare-empty">
              <svg viewBox="0 0 114 62" aria-hidden="true" fill="none">
                {[0, 1].map((i) => (
                  <g
                    key={i}
                    transform={`translate(${i ? 68 : 4} 6) rotate(${i ? 6 : -6} 21 25)`}
                    stroke={i ? 'var(--violet)' : 'var(--blue)'}
                  >
                    <rect width="42" height="50" rx="7" fill="var(--paper)" strokeOpacity=".5" />
                    <path
                      d="M10 12H21M10 21H32M10 29H32M10 37H25"
                      strokeWidth="3.5"
                      strokeLinecap="round"
                      opacity=".32"
                    />
                  </g>
                ))}
                <circle cx="57" cy="31" r="14" fill="var(--action)" />
                <path
                  d="M50 28H64L60 24M64 34H50L54 38"
                  stroke="white"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <div>
                <strong>添加文献进行对比</strong>
                <p>在下方选择 2 至 4 条记录，比较带宽、信噪失真比、功耗和能效。</p>
              </div>
            </div>
          )}
        </Panel>
      )}
      <div className={'card research-filter' + (library ? ' library-filter' : map ? ' map-filter' : '')}>
        {library && (
          <Seg
            active={source}
            set={setSource}
            items={[
              ['topic', 'NS-SAR 专题 · ' + entries.length + ' 篇'],
              ['survey', 'ADC 性能表 · ' + records.length + ' 条'],
            ]}
          />
        )}
        <label className="search-input">
          <Search />
          <input
            aria-label="搜索文献"
            placeholder={library ? '标题、作者、DOI、技术词…' : '搜索标题、作者、DOI…'}
            value={q}
            onChange={(e) => {
              query(e.target.value)
            }}
          />
          {q && (
            <IconBtn
              label="清空搜索"
              action={() => {
                query('')
              }}
            >
              <X />
            </IconBtn>
          )}
        </label>
        {!topic && (
          <div className="survey-options">
            <Select
              label="筛选架构"
              value={types.length > 1 ? -2 : families.indexOf(types[0])}
              items={[
                [-1, '全部架构'],
                ...(types.length > 1 ? [[-2, '已选 ' + types.length + ' 类'] as [number, string]] : []),
                ...families.map((n, i) => [i, n] as [number, string]),
              ]}
              change={(i) => selectTypes(i < 0 ? [] : [families[i]])}
            />
            <Select
              label="筛选会议"
              value={venue}
              items={[['all', '全部会议'], 'ISSCC', 'VLSI']}
              change={(v) => {
                meeting(v)
                flip(1)
              }}
            />
            <Select
              label="筛选年份"
              value={since}
              items={[
                [1997, '全部年份'],
                ...Array.from({ length: 29 }, (_, i) => [2026 - i, 2026 - i + ' 年起'] as [number, string]),
              ]}
              change={(v) => {
                year(v)
                flip(1)
              }}
            />
            <button className="plain" onClick={reset}>
              重置
            </button>
          </div>
        )}
        {!compare && (
          <a href="#compare" className="button sm primary">
            <GitCompareArrows />
            对比 ({selected.length})
          </a>
        )}
        {map && (
          <>
            <RangeFilters
              ranges={ranges}
              update={(v) => {
                setRanges(v)
                flip(1)
              }}
            />
            <FamilyFilters
              active={types}
              select={selectTypes}
              all={all}
              match={(v) => {
                setAll(v)
                flip(1)
              }}
            />
          </>
        )}
      </div>
      {topic ? (
        <Bibliography
          results={entries}
          show={openArticle}
          openPoint={openPoint}
          page={articlePage}
          flip={turn}
          clear={() => query('')}
        />
      ) : (
        <>
          {map && (
            <Scatter
              list={list}
              show={detail}
              active={types}
              ranges={ranges}
              bench={bench}
              peers={peers}
              update={updateBench}
              edit={() => editDesign(designIndex(bench))}
              add={() => editDesign(points.length)}
              notify={notify}
            />
          )}
          {bench.group && <DesignCompare bench={bench} update={updateBench} edit={editDesign} />}
          <section className="card paper-list">
            <div className="inline-actions">
              <h3>
                <BookOpen />
                {nearby ? '相近工况' : '文献记录'} <span>{list.length}</span>
              </h3>
              <div className="inline-actions">
                <Select
                  label="排序"
                  items={[
                    ...(design ? [['nearest', '工况从近到远'] as [string, string]] : []),
                    ['year', '年份从新到旧'],
                    ['sndr', 'SNDR 从高到低'],
                    ['power', '功耗从低到高'],
                    ['fs', '采样速度从高到低'],
                    ['bw', '带宽从高到低'],
                    ['schreier', 'Schreier 从高到低'],
                  ]}
                  value={sort}
                  change={(v) => {
                    by(v)
                    flip(1)
                  }}
                />
                <button className="plain" disabled={!list.length} onClick={() => download(list)}>
                  <Download />
                  导出 CSV
                </button>
              </div>
            </div>
            <div className="scroll-table">
              <table className="survey-table">
                <thead>
                  <tr>
                    <th>文献 / 会议</th>
                    <th>架构</th>
                    <th>采样速度</th>
                    <th>带宽</th>
                    <th>SNDR HF</th>
                    <th>功耗</th>
                    <th>对比</th>
                  </tr>
                </thead>
                <tbody>
                  {list.slice(start, start + rows).map((p) => {
                    const family = displayFamily(p, types)
                    const others = p.tags.filter((tag) => tag !== family)
                    return (
                      <tr key={p.index} className={selected.includes(p.index) ? 'is-picked' : ''}>
                        <td>
                          <button className="paper-title" onClick={() => detail(p)}>
                            {p.title}
                          </button>
                          <span>
                            {p.venue} {p.year}　·　{p.id}　·　{p.authors.split(',')[0]}
                          </span>
                          {design && (
                            <div className="design-gap">
                              <span>工况倍率 {short(proximity(p, design).worst, 2)} ×</span>
                              {p.sndr !== null && (
                                <span>设计 SNDR − 文献 HF　{difference(design.sndr, p.sndr, 'sndr')}</span>
                              )}
                            </div>
                          )}
                        </td>
                        <td>
                          <div className="arch-tag" title={p.arch}>
                            <i style={{ background: color(family) }} />
                            {family}
                          </div>
                          {!!others.length && <small className="arch-more">{others.join(' · ')}</small>}
                        </td>
                        <td data-label="采样速度">{fields[3][1](p)}</td>
                        <td data-label="带宽">{fields[2][1](p)}</td>
                        <td data-label="SNDR HF">{fields[5][1](p)}</td>
                        <td data-label="功耗">{mw(p.power)}</td>
                        <td>{action(p)}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
            {!list.length && (
              <div className="no-results">
                没有匹配的文献。
                <button className="plain" onClick={reset}>
                  清除筛选条件
                </button>
              </div>
            )}
            <div className="page-nav">
              <span>
                {list.length ? start + 1 : 0} – {Math.min(start + rows, list.length)} / {list.length}
              </span>
              <span>
                <IconBtn label="上一页" action={() => flip(page - 1)} disabled={page <= 1}>
                  <ChevronLeft />
                </IconBtn>
                {page} / {max}
                <IconBtn label="下一页" action={() => flip(page + 1)} disabled={page >= max}>
                  <ChevronRight />
                </IconBtn>
              </span>
            </div>
          </section>
          <Credit />
        </>
      )}
      {editor !== null && (
        <DesignEditor
          a={a}
          current={points[editor] ?? null}
          suggested={editor === points.length && design ? '设计 ' + designLetter(editor) : undefined}
          apply={setDesign}
          close={() => editDesign(null)}
        />
      )}
      {article && <ArticleDialog doc={article} close={() => openArticle(null)} openPoint={openPoint} />}
      {focus && (
        <Modal
          title={focus.venue + ' ' + focus.year + '　·　' + focus.id}
          usage="measurement"
          close={() => detail(null)}
          wide
        >
          <div className="paper-detail">
            <h2>{focus.title}</h2>
            <p>{focus.authors}</p>
            <dl>
              {fields.map(([k, f]) => (
                <div key={k}>
                  <dt>{k}</dt>
                  <dd>{f(focus)}</dd>
                </div>
              ))}
            </dl>
            {focus.doi ? (
              <a href={doiLink(focus)} target="_blank" rel="noreferrer">
                {focus.doi} <ExternalLink />
              </a>
            ) : (
              <span className="small-note">此条记录没有 DOI，可用完整标题检索。</span>
            )}
            {focus.doi !== data[focus.index].doi && (
              <p className="doi-notice">
                原表 DOI {data[focus.index].doi} 指向 ISSCC 2023 第 10.3 篇。此处按第 10.7
                篇的题名与作者校正，导出时附原值。
              </p>
            )}
            {focus.article && (
              <div className="article-points">
                <button
                  className="add-paper"
                  onClick={() => {
                    openArticle(focus.article!)
                    detail(null)
                  }}
                >
                  <BookOpen />
                  查看专题文献 · {focus.article.id}
                </button>
              </div>
            )}
            <div className="dialog-foot">
              {action(focus)}
              <button className="button" onClick={() => download([focus])}>
                <Download />
                导出记录
              </button>
              <a href="#compare" className="button primary" onClick={() => detail(null)}>
                查看对比
                <ArrowRight />
              </a>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}
export function Research(p: Props) {
  return p.id === 'fom' ? <FoM a={p.a} /> : <Collection {...p} />
}

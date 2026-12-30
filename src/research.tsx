import sourceTable from '../data/survey.json'
import * as engine from '../_build/adc-kernel.mjs'
import { fomPage, surveyCompare, surveyDetail, surveyTable } from '../_build/adc-view.mjs'
import { useState, useMemo } from 'react'
import { GitCompareArrows, Search, X } from 'lucide-react'
import type { Analysis } from './dsp'
import { useToolState, IconBtn, Modal, Seg, Select, type Notify } from './ui'
import { ArticleDialog, Bibliography } from './bibliography'
import { matcher, catalog, type Article } from './literature'
import { papers, families, emptyRanges, interval, type Family, type Paper } from './survey'
import { FamilyFilters, RangeFilters, Scatter, familyOptions } from './surveyMap'
import { DesignCompare } from './designCompare'
import {
  designList,
  designLetter,
  designIndex,
  editDesignPoint,
  appendDesigns,
  emptyBenchmark,
  neighbors,
  pointInfo,
  type Benchmark,
  type DesignPoint,
} from './benchmark'
import { DesignEditor } from './benchmarkView'

type Props = { id: string; selected: number[]; choose: (x: number[]) => void; a: Analysis; notify: Notify }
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
  const [article, openArticle] = useState<Article | null>(null)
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
      entries: library ? catalog.articles.filter((d) => match(d.text)) : [],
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
  const choice = { papers, originals: sourceTable, selected, choose, notify, detail }
  const compare = id === 'compare'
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
      {compare && surveyCompare(choice)}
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
          {surveyTable({
            list,
            choice,
            active: types,
            families: familyOptions,
            design: design ? pointInfo(design) : undefined,
            nearby,
            page,
            flip,
            sort,
            order: by,
            reset,
          })}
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
          {surveyDetail(
            choice,
            focus,
            () => openArticle(catalog.articles.find((v) => v.doc.id === focus.article?.id) ?? null),
            () => detail(null),
          )}
        </Modal>
      )}
    </div>
  )
}
function FoM({ a }: Props) {
  return fomPage(a)
}
export function Research(p: Props) {
  return p.id === 'fom' ? <FoM {...p} /> : <Collection {...p} />
}

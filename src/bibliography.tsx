import { useRef } from 'react'
import { BookOpen, ChevronLeft, ChevronRight, Download, ExternalLink, FileText, Table2 } from 'lucide-react'
import { IconBtn, Modal, save, saveCSV, Select, useToolState } from './ui'
import { linkedCount, matcher, publications, type Publication } from './literature'
import survey from '../data/survey.json'

const scopes = ['核心候选', '综述与方法', '相关', '基础']
const years = [...new Set(publications.map((d) => d.year))]
const shortcuts = ['EF', 'CIFF', '无源', 'MES', 'kT/C', 'MASH', '流水线', '时间交织']
const size = 10
const venues = [...new Set(publications.map((d) => d.short))].sort((a, b) => a.localeCompare(b, 'en'))
const defaultFilters = { scope: '', year: 0, content: '', topic: '', venue: '' }

function bibtex(rows: Publication[]) {
  save(
    (rows.length === 1 ? rows[0].id : 'NS-SAR') + '.bib',
    rows.map((d) => d.bib).join('\n\n') + '\n',
    'application/x-bibtex;charset=utf-8',
  )
}
const pointName = (n: number) => {
  const s = survey[n]
  return [s.venue, s.year, s.id].join(' ')
}
function csv(rows: Publication[]) {
  saveCSV('NS-SAR_publications.csv', [
    [
      '编号',
      '年份',
      '文献类型',
      '标题',
      '作者',
      '刊物或会议',
      '卷',
      '期',
      '页码',
      'DOI',
      '来源链接',
      '查阅版本',
      '收录范围',
      '架构线索',
      '技术标签',
      '阅读范围',
      '中文要点',
      '关联的 ADC Survey 工作点',
    ],
    ...rows.map((d) => [
      d.id,
      d.year,
      d.kind,
      d.title,
      d.authors,
      d.venue,
      d.volume,
      d.issue,
      d.pages,
      d.doi,
      d.url,
      d.copy,
      d.scope,
      d.architecture,
      d.tags.join(' · '),
      d.reading,
      d.contribution,
      d.points.map(pointName).join(' | '),
    ]),
  ])
}

type OpenPoint = (index: number) => void
export function ArticleDialog({
  doc: d,
  close,
  openPoint,
}: {
  doc: Publication
  close: () => void
  openPoint: OpenPoint
}) {
  const ref = [
    d.venue,
    !d.venue.includes(String(d.year)) && d.year,
    d.volume && 'Vol. ' + d.volume,
    d.issue && 'No. ' + d.issue,
    d.pages && 'pp. ' + d.pages,
  ]
    .filter(Boolean)
    .join(' · ')
  return (
    <Modal title={d.id + '　·　' + d.kind + '　·　' + d.reading} usage="citation" close={close} wide>
      <div className="paper-detail article-detail">
        <h2>{d.title}</h2>
        <p>{d.authors.replaceAll('; ', ', ')}</p>
        <p className="article-ref">{ref}</p>
        <a href={d.url} target="_blank" rel="noreferrer">
          {d.doi || '学位论文机构库'} <ExternalLink />
        </a>
        <div className="article-summary">
          <strong>{d.scope}</strong>
          {d.architecture && <span>{d.architecture}</span>}
          {d.contribution && <p>{d.contribution}</p>}
          {d.reading === '题录' && <p>仅核对题录。技术词来自题名，具体电路与指标请查原文。</p>}
        </div>
        {!!d.points.length && (
          <div className="article-points">
            {d.points.map((n) => (
              <button key={n} className="add-paper" onClick={() => openPoint(n)}>
                <Table2 />
                查看性能表 · {pointName(n)}
              </button>
            ))}
          </div>
        )}
        <div className="dialog-foot">
          {d.copy && (
            <a className="button" href={d.copy} target="_blank" rel="noreferrer">
              <FileText />
              查阅版本
              <ExternalLink />
            </a>
          )}
          <button className="button" onClick={() => bibtex([d])}>
            <Download />
            BibTeX
          </button>
          <a className="button primary" href={d.url} target="_blank" rel="noreferrer">
            原文入口
            <ExternalLink />
          </a>
        </div>
      </div>
    </Modal>
  )
}

type Props = {
  results: Publication[]
  show: (d: Publication) => void
  openPoint: OpenPoint
  page: number
  flip: (n: number) => void
  clear: () => void
}
export function Bibliography({ results, show, openPoint, page, flip, clear }: Props) {
  const [filters, set] = useToolState('library-nssar-filters', defaultFilters)
  const listRef = useRef<HTMLElement>(null)
  const { scope, year, content, topic, venue } = filters
  const change = (patch: Partial<typeof filters>) => {
    set({ ...filters, ...patch })
    flip(1)
  }
  const reset = () => {
    change(defaultFilters)
    clear()
  }
  const hasTopic = matcher(topic)
  const rows = results.filter(
    (d) =>
      (!scope || scope === d.scope) &&
      (!year || d.year === year) &&
      (!venue || d.short === venue) &&
      (content !== 'note' || d.contribution) &&
      (content !== 'copy' || d.copy) &&
      (content !== 'full' || d.reading.includes('全文')) &&
      (content !== 'abstract' || d.reading === '摘要') &&
      (content !== 'meta' || d.reading === '题录') &&
      (content !== 'point' || d.points.length) &&
      (content !== 'new' || !d.points.length) &&
      hasTopic(d.text),
  )
  const max = Math.max(1, Math.ceil(rows.length / size))
  const current = Math.min(page, max)
  const start = (current - 1) * size
  const move = (n: number) => {
    flip(n)
    if (listRef.current && listRef.current.getBoundingClientRect().top < 0)
      listRef.current.scrollIntoView({ block: 'start' })
  }
  return (
    <>
      <section className="card paper-list article-list" ref={listRef}>
        <div className="inline-actions">
          <h3 aria-live="polite">
            <BookOpen />
            专题文献 <span>{rows.length} 篇</span>
          </h3>
          <div className="inline-actions article-actions">
            <Select
              label="收录范围"
              value={scope}
              items={[['', '全部范围'], ...scopes]}
              change={(scope) => change({ scope })}
            />
            <Select
              label="期刊、会议或机构"
              value={venue}
              items={[['', '全部出处'], ...venues]}
              change={(venue) => change({ venue })}
            />
            <Select
              label="出版年份"
              value={year}
              items={[[0, '全部年份'], ...years]}
              change={(year) => change({ year })}
            />
            <Select
              label="阅读与来源"
              value={content}
              items={[
                ['', '全部资料'],
                ['new', '原表未收录'],
                ['note', '有中文要点'],
                ['full', '全文精读或选读'],
                ['abstract', '依据摘要'],
                ['meta', '仅题录'],
                ['copy', '有查阅链接'],
                ['point', '已关联性能表'],
              ]}
              change={(content) => change({ content })}
            />
            <button className="plain" onClick={reset}>
              重置
            </button>
          </div>
        </div>
        <div className="article-toolbar">
          <div className="article-topics" aria-label="技术关键词">
            {shortcuts.map((s) => (
              <button
                key={s}
                aria-pressed={topic === s}
                onClick={() => change({ topic: topic === s ? '' : s })}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="inline-actions">
            <button
              className="plain"
              disabled={!rows.length}
              onClick={() => bibtex(rows)}
              title="导出全部筛选结果"
            >
              <Download />
              导出 BibTeX
            </button>
            <button
              className="plain"
              disabled={!rows.length}
              onClick={() => csv(rows)}
              title="导出全部筛选结果"
            >
              <Download />
              导出 CSV
            </button>
          </div>
        </div>
        {rows.slice(start, start + size).map((d) => (
          <article className="article-row" key={d.id}>
            <div className="article-source">
              <b>{d.year}</b>
              <span title={d.venue}>{d.short.length > 19 ? d.kind : d.short}</span>
            </div>
            <div className="article-body">
              <button className="paper-title" onClick={() => show(d)}>
                {d.title}
              </button>
              <div className="article-byline">
                <span>
                  {d.authors.split(';')[0]}
                  {d.authors.includes(';') ? ' 等' : ''}
                </span>
                <span>{d.id}</span>
                <span>{d.scope}</span>
                <span>{d.reading}</span>
                {d.tags.map((t) => (
                  <span className="article-tag" key={t}>
                    {t}
                  </span>
                ))}
              </div>
              {d.contribution && <p title={d.contribution}>{d.contribution}</p>}
            </div>
            <div className="article-links">
              <a href={d.url} target="_blank" rel="noreferrer" title={d.doi || d.venue}>
                {d.doi ? 'DOI' : '机构库'}
                <ExternalLink />
              </a>
              {d.copy && (
                <a href={d.copy} target="_blank" rel="noreferrer" title="打开研究时查阅的版本">
                  查阅版
                  <FileText />
                </a>
              )}
              {d.points.map((n) => (
                <button key={n} onClick={() => openPoint(n)} title={pointName(n)}>
                  性能表
                  <Table2 />
                </button>
              ))}
            </div>
          </article>
        ))}
        {!rows.length && (
          <div className="no-results">
            没有匹配的专题文献。
            <button className="plain" onClick={reset}>
              清除筛选条件
            </button>
          </div>
        )}
        <div className="page-nav">
          <span>
            {rows.length ? start + 1 : 0} – {Math.min(start + size, rows.length)} / {rows.length}
          </span>
          <span>
            <IconBtn label="上一页" action={() => move(current - 1)} disabled={current <= 1}>
              <ChevronLeft />
            </IconBtn>
            {current} / {max}
            <IconBtn label="下一页" action={() => move(current + 1)} disabled={current >= max}>
              <ChevronRight />
            </IconBtn>
          </span>
        </div>
      </section>
      <div className="credit">
        <p>
          专题按出版物计数，会议版与期刊版分列。{publications.length} 篇中有 {linkedCount} 篇与 ADC
          性能表关联。技术词用于检索，可能涉及文中对照方案。
        </p>
        <p>
          题录来自
          Crossref、OpenAlex、出版社和高校机构库。中文要点依据标注的阅读范围整理。查阅版可能为作者稿，引用时请核对正式版本。
        </p>
      </div>
    </>
  )
}

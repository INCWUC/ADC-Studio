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
import { type Analysis, metric, hz, short, clamp } from './dsp'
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
  useSize,
  type Notify,
} from './ui'
import data from '../data/survey.json'
const cats = ['SAR', 'NS-SAR', 'Pipeline', 'ΔΣ', '其他']
const palette = ['#2164f6', '#e85278', '#06aa8b', '#8953db', '#a3aec4']
function group(arch: string, title: string) {
  if (/SAR/i.test(arch + ' ' + title) && /noise[\s-]*shap|ns[\s-]*sar|sar[\s-]*ns/i.test(title)) return 1
  if (/pipe/i.test(arch)) return 2
  if (/SDCT|SDSC/i.test(arch)) return 3
  if (/SAR/i.test(arch)) return 0
  return 4
}
const papers = data.map((p, index) => ({ ...p, index, cat: group(p.arch, p.title) }))
type Paper = (typeof papers)[number]
type Props = { id: string; selected: number[]; choose: (x: number[]) => void; a: Analysis; notify: Notify }
type Axis = 'sndr' | 'power' | 'walden' | 'schreier'
const axisLabels: Record<Axis, string> = {
  sndr: 'SNDR HF (dB)',
  power: '功耗 (mW)',
  walden: 'Walden (fJ/step)',
  schreier: 'Schreier (dB)',
}
const mw = (x: number | null) =>
  x === null
    ? '—'
    : x >= 1
      ? short(x) + ' W'
      : x >= 0.001
        ? short(x * 1e3) + ' mW'
        : x >= 1e-6
          ? short(x * 1e6) + ' µW'
          : short(x * 1e9) + ' nW'
const fields: [string, (p: Paper) => string][] = [
  ['会议与年份', (p) => p.venue + ' ' + p.year + ' · ' + p.id],
  ['架构标签', (p) => p.arch || '—'],
  ['带宽 (fsnyq/2)', (p) => (p.bw ? hz(p.bw) : '—')],
  ['采样频率', (p) => (p.fs ? hz(p.fs) : '—')],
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
        NS-SAR 为标题关键词与 SAR 标签辅助筛选的候选，可能漏收或误收。其余依次按 Pipe、SDCT / SDSC、SAR
        标签分组，混合架构请核查论文。原始标题与 DOI 未逐篇复核。
      </p>
    </div>
  )
}
function download(p: Paper[]) {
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
    ]),
  ])
}
function Scatter({ list, show }: { list: Paper[]; show: (v: Paper) => void }) {
  const [axis, change] = useState<Axis>('sndr')
  const [holder, { width, height }] = useSize<HTMLDivElement>()
  const [hover, point] = useState<Paper | null>(null)
  const W = width || 850,
    H = height || 380,
    L = W < 470 ? 44 : 64,
    R = W - 22,
    T = 30,
    B = H - 45,
    log = axis === 'power' || axis === 'walden'
  const rows = list.filter((p) => p[axis] !== null && p.bw && (!log || p[axis]! > 0))
  const val = (p: Paper) => p[axis]! * (axis === 'power' ? 1e3 : 1)
  const ys = rows.map((p) => (log ? Math.log10(val(p)) : val(p)))
  const floor = Math.min(...ys),
    ceil = Math.max(...ys)
  const unit = log ? 1 : Math.max(1, Math.ceil((ceil - floor) / 6 / 5) * 5)
  const lo = rows.length ? Math.floor(floor / unit) * unit : 0,
    hi = rows.length ? Math.max(lo + unit, Math.ceil(ceil / unit) * unit) : 5
  const step = log && hi - lo > 7 ? 2 : unit
  const screen = (p: Paper) => ({
    x: L + ((Math.log10(p.bw!) - 1) / 10) * (R - L),
    y: B - (((log ? Math.log10(val(p)) : val(p)) - lo) / (hi - lo)) * (B - T),
  })
  const ticks = Array.from({ length: 11 }, (_, j) => 10 ** (j + 1))
  return (
    <Panel
      title={'带宽与 ' + axisLabels[axis].split(' (')[0]}
      action={
        <Select
          label="纵轴"
          value={axis}
          change={change}
          items={(Object.keys(axisLabels) as Axis[]).map((k) => [k, axisLabels[k]] as [Axis, string])}
        />
      }
    >
      <div className="scatter" ref={holder}>
        <svg
          viewBox={`0 0 ${W} ${H}`}
          fontSize="11"
          fill="#6d819f"
          onMouseLeave={() => point(null)}
          aria-label="ADC 性能散点图"
          role="img"
        >
          <text x={L} y="11">
            {axisLabels[axis]}
          </text>
          {ticks.map((t, j) => {
            const x = L + ((R - L) * j) / 10
            return (
              <g key={t}>
                <path d={`M${x} ${T}V${B}`} stroke="#e8eef6" strokeDasharray="4 4" />
                {(W >= 650 || j % 2 === 0) && (
                  <text x={x} y={B + 20} textAnchor={j === 10 ? 'end' : j === 0 ? 'start' : 'middle'}>
                    {hz(t).replace('Hz', '').trim()}
                  </text>
                )}
              </g>
            )
          })}
          {Array.from({ length: Math.floor((hi - lo) / step) + 1 }, (_, j) => {
            const y = B - ((B - T) * j * step) / (hi - lo),
              v = lo + j * step
            return (
              <g key={j}>
                <path d={`M${L} ${y}H${R}`} stroke="#dce5f1" strokeDasharray="4 4" />
                <text textAnchor="end" x={L - 9} y={y + 4}>
                  {log ? '1e' + v : v}
                </text>
              </g>
            )
          })}
          <text textAnchor="middle" x={(R + L) / 2} y={H - 2}>
            带宽 (Hz · 对数)
          </text>
          {rows.map((p) => {
            const { x, y } = screen(p)
            return (
              <circle
                key={p.index}
                cx={x}
                cy={y}
                r={p.cat === 1 ? 5 : 4}
                stroke="white"
                strokeWidth=".7"
                fill={palette[p.cat]}
                opacity={p.cat === 1 || rows.length < 120 ? 0.96 : 0.72}
                onMouseEnter={() => point(p)}
                onClick={() => {
                  show(p)
                  point(null)
                }}
              />
            )
          })}
          {hover && rows.includes(hover) && (
            <circle
              cx={screen(hover).x}
              cy={screen(hover).y}
              r="7"
              stroke="#1e386a"
              strokeWidth="1.5"
              fill="none"
              pointerEvents="none"
            />
          )}
        </svg>
        {!rows.length && <div className="scatter-empty">当前条件下没有可绘制的记录</div>}
        {hover && rows.includes(hover) && (
          <div
            className="scatter-tip"
            style={{
              left: clamp(screen(hover).x - 125, 0, Math.max(W - 260, 0)),
              ...(screen(hover).y < H / 2
                ? { top: screen(hover).y + 12 }
                : { bottom: H - screen(hover).y + 12 }),
            }}
          >
            <strong>
              {hover.year} {hover.venue} · {hover.arch}
            </strong>
            <span>{hover.title}</span>
            <b>
              {hz(hover.bw!)}　·　{axisLabels[axis]}　{short(val(hover))}
            </b>
          </div>
        )}
      </div>
      <div className="plot-keys">
        {cats.map((n, i) => (
          <span key={n}>
            <i style={{ background: palette[i] }} />
            {n}
          </span>
        ))}
        <span>{rows.length} 条可绘制 · 点击数据点查看</span>
      </div>
    </Panel>
  )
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

function Collection({ id, selected, choose, notify }: Props) {
  const [q, search] = useToolState(id + '-query', ''),
    [cat, filter] = useToolState(id + '-cat', -1),
    [venue, meeting] = useToolState(id + '-venue', 'all'),
    [since, year] = useToolState(id + '-year', 1997)
  const [focus, detail] = useState<Paper | null>(null),
    [page, flip] = useToolState(id + '-page', 1),
    [sort, by] = useToolState(id + '-sort', 'year')
  const list = useMemo(() => {
    const keywords = q.trim().toLowerCase().split(/\s+/)
    const filtered = papers.filter(
      (p) =>
        p.year >= since &&
        (venue === 'all' || p.venue === venue) &&
        (cat === -1 || cat === p.cat) &&
        keywords.every((k) =>
          [p.authors, p.title, p.year, p.doi, p.venue, p.arch, cats[p.cat]]
            .join(' ')
            .toLowerCase()
            .includes(k),
        ),
    )
    if (sort === 'sndr') filtered.sort((a, b) => (b.sndr ?? -1) - (a.sndr ?? -1))
    if (sort === 'power') filtered.sort((a, b) => (a.power ?? Infinity) - (b.power ?? Infinity))
    if (sort === 'bw') filtered.sort((a, b) => (b.bw ?? 0) - (a.bw ?? 0))
    if (sort === 'schreier') filtered.sort((a, b) => (b.schreier ?? 0) - (a.schreier ?? 0))
    return filtered
  }, [q, cat, venue, since, sort])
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
    filter(-1)
    year(1997)
    flip(1)
    by('year')
  }
  return (
    <div className="stack">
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
                        <button onClick={() => detail(p)}>{p.title}</button>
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
            <div className="hint">
              <Info />
              从下方表格添加 2 至 4 条记录，查看频率、功耗、分辨性能和能效差异。
            </div>
          )}
        </Panel>
      )}
      <div className="card research-filter">
        <label className="search-input">
          <Search />
          <input
            aria-label="搜索文献"
            placeholder="搜索标题、作者、DOI…"
            value={q}
            onChange={(e) => {
              search(e.target.value)
              flip(1)
            }}
          />
          {q && (
            <IconBtn
              label="清空搜索"
              action={() => {
                search('')
                flip(1)
              }}
            >
              <X />
            </IconBtn>
          )}
        </label>
        <Select
          label="筛选架构"
          value={cat}
          items={[[-1, '全部架构'], ...cats.map((n, i) => [i, n] as [number, string])]}
          change={(v) => {
            filter(v)
            flip(1)
          }}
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
        {!compare && (
          <a href="#compare" className="button sm primary">
            <GitCompareArrows />
            对比 ({selected.length})
          </a>
        )}
      </div>
      {id === 'map' && <Scatter list={list} show={detail} />}
      <section className="card paper-list">
        <div className="inline-actions">
          <h3>
            <BookOpen />
            文献记录 <span>{list.length}</span>
          </h3>
          <div className="inline-actions">
            <Select
              label="排序"
              items={[
                ['year', '年份从新到旧'],
                ['sndr', 'SNDR 从高到低'],
                ['power', '功耗从低到高'],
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
          <table>
            <thead>
              <tr>
                <th>文献 / 会议</th>
                <th>架构</th>
                <th>带宽</th>
                <th>SNDR HF</th>
                <th>功耗</th>
                <th>对比</th>
              </tr>
            </thead>
            <tbody>
              {list.slice(start, start + rows).map((p) => (
                <tr key={p.index}>
                  <td>
                    <button className="paper-title" onClick={() => detail(p)}>
                      {p.title}
                    </button>
                    <span>
                      {p.venue} {p.year}　·　{p.id}　·　{p.authors.split(',')[0]}
                    </span>
                  </td>
                  <td>
                    <div className="arch-tag">
                      <i style={{ background: palette[p.cat] }} />
                      {cats[p.cat]}
                    </div>
                  </td>
                  <td>{fields[2][1](p)}</td>
                  <td>{fields[5][1](p)}</td>
                  <td>{mw(p.power)}</td>
                  <td>{action(p)}</td>
                </tr>
              ))}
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
      {focus && (
        <Modal title={focus.venue + ' ' + focus.year + '　·　' + focus.id} close={() => detail(null)} wide>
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

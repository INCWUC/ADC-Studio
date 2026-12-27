import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppearance, AppearanceButton, AppearancePicker } from './appearance'
import { version } from '../package.json'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  FileChartColumn,
  FileCode,
  FileSpreadsheet,
  FileText,
  FolderOpen,
  Image,
  Menu,
  PanelLeft,
  Search,
  Settings,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react'
import { type Source, type Params, makeDemo, analyze, num } from './dsp'
import { groups, findTab, routes } from './nav'
import { IconBtn, Modal, Pop, Toggle, UsageButton, save, baseName, savedTools, loadTools } from './ui'
import { Analyzer } from './analyzer'
import { FilterPage } from './filterPage'
import { TonesPage } from './tonesPage'
import { exportPlot } from './spectrum'
import { Help } from './guide'
import { ImportDialog } from './import'
import { exportResult, ExportPage } from './exports'
import { ProjectDialog } from './projectDialog'
import { encodeProject, recordLimit, type Snapshot } from './project'
import { RecordsDialog, renamed } from './records'
import { StaticPage } from './static'
import { ScopePage } from './scopeView'
import { defaultDensity } from './density'
import { DesignTools } from './design'
import { SarLab } from './sarLab'
import { StudioTools } from './studio'
import { Research } from './research'
import { DelayPage } from './delay'
import { PVTPage } from './pvt'
import { PaperPage } from './paper'
import type { Trace } from './figure'

const demos = [makeDemo(), makeDemo(1), makeDemo(2)]
const routeNow = () => findTab(location.hash.slice(1))
export function go(id: string) {
  location.hash = id
}
function getPref(name: string, initial: boolean) {
  try {
    const v = localStorage.getItem('adc-' + name)
    return v !== null ? v === 'true' : initial
  } catch {
    return initial
  }
}
function usePref(name: string, initial = false): [boolean, (v: boolean) => void] {
  const [v, set] = useState(() => getPref(name, initial))
  return [
    v,
    (val) => {
      set(val)
      try {
        localStorage.setItem('adc-' + name, String(val))
      } catch {}
    },
  ]
}
function Brand({ onHome }: { onHome?: () => void }) {
  return (
    <a className="brand" href="#fft" onClick={onHome} aria-label="ADC Studio 首页">
      <img
        width={34}
        height={34}
        src={document.querySelector<HTMLLinkElement>('link[rel=icon]')?.href}
        alt=""
      />
      <span>ADC Studio</span>
    </a>
  )
}
function SearchBox({ close }: { close: () => void }) {
  const [q, query] = useState(''),
    [pos, move] = useState(0)
  const list = routes.filter((t) =>
    [t.name, t.keywords, t.group, t.sub].join(' ').toLowerCase().includes(q.toLowerCase().trim()),
  )
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
  }, [])
  useEffect(() => {
    document.getElementById('search-' + pos)?.scrollIntoView({ block: 'nearest' })
  }, [pos])
  return (
    <Modal title="搜索工具" usage="search" close={close}>
      <div
        className="search-dialog"
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.target !== ref.current) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            move((pos + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % Math.max(1, list.length))
          }
          if (e.key === 'Enter' && list[pos]) {
            e.preventDefault()
            go(list[pos].id)
            close()
          }
        }}
      >
        <label className="search-input">
          <Search />
          <input
            ref={ref}
            aria-label="输入工具名称或关键词"
            placeholder="输入工具名称或关键词，如 NTF、噪声、FFT"
            value={q}
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={true}
            aria-controls="tool-results"
            aria-activedescendant={list[pos] ? 'search-' + pos : undefined}
            onChange={(e) => {
              query(e.target.value)
              move(0)
            }}
          />
        </label>
        <div id="tool-results" className="results" role="listbox" aria-label="搜索结果">
          {list.map((t, i) => (
            <button
              className={pos === i ? 'current' : ''}
              key={t.id}
              id={'search-' + i}
              tabIndex={-1}
              role="option"
              aria-selected={pos === i}
              onMouseMove={() => move(i)}
              onClick={() => {
                go(t.id)
                close()
              }}
            >
              <t.icon />
              <div>
                <b>{t.name}</b>
                <small>{t.sub}</small>
              </div>
              <span>{t.group}</span>
              <ArrowRight />
            </button>
          ))}
          {!list.length && <p>未匹配到工具，请尝试其他关键词。</p>}
        </div>
        <footer className="search-keys">
          <span>{list.length} 个工具</span>
          <kbd>↑</kbd>
          <kbd>↓</kbd> 选择 <kbd>Enter</kbd> 打开 <kbd>Esc</kbd> 关闭
        </footer>
      </div>
    </Modal>
  )
}
function App() {
  const appearance = useAppearance()
  const [tab, setTab] = useState(routeNow)
  const [compact, collapse] = usePref('compact'),
    [tight, condense] = usePref('dense')
  const [mobile, drawer] = useState(false),
    [fold, foldGroup] = useState<string[]>([])
  const [dialog, show] = useState(''),
    [toast, tell] = useState('')
  const [options, setOptions] = useState(defaultDensity)
  const [region, setRegion] = useState<[number, number]>()
  const [data, datasets] = useState<Source[]>(demos)
  const records = data.filter((s) => !s.demo)
  const [incoming, hold] = useState<{ s: Source; destination: string }>()
  const [traces, setTraces] = useState<Trace[]>([])
  const [pendingFiles, stageFiles] = useState<File[]>()
  const [useBatch, showBatch] = useState(false)
  const [src, source] = useState(demos[0]),
    [config, setParams] = useState(demos[0].params)
  const applied = useRef(new WeakMap<Source, Params>())
  const drafts = useRef(new WeakMap<Source, Params>())
  const [draft, holdDraft] = useState<Params>()
  const edit = (p?: Params) => {
    const next = p && JSON.stringify(p) !== JSON.stringify(config) ? p : undefined
    if (next) drafts.current.set(src, next)
    else drafts.current.delete(src)
    holdDraft(next)
  }
  const apply = (p: Params) => {
    edit()
    applied.current.set(src, p)
    setParams(p)
  }
  const [compare, setCompare] = useState<Source>(),
    [dropFile, passFile] = useState<File>()
  const [revision, setRevision] = useState(0)
  const [selected, selectPapers] = useState<number[]>([])
  const toastTimer = useRef<number>(0)
  const notify = useCallback((s: string) => {
    tell(s)
    clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => tell(''), 3200)
  }, [])
  const a = useMemo(() => analyze(src, config), [src, config])
  const close = () => {
    show('')
    hold(undefined)
    passFile(undefined)
  }
  const pick = (s: Source) => {
    source(s)
    setRegion(undefined)
    setOptions((o) => ({ ...o, bits: Math.max(2, Math.min(16, s.bits ?? o.bits)), known: false }))
    setRevision((v) => v + 1)
    setParams(applied.current.get(s) ?? s.params)
    holdDraft(drafts.current.get(s))
    setCompare(undefined)
  }
  const add = (s: Source, destination = 'fft', replace?: Source) => {
    const other = data.filter((item) => item !== s && item !== replace)
    if (!replace && !records.includes(s) && records.length >= recordLimit) {
      hold({ s, destination })
      passFile(undefined)
      show('records')
      return
    }
    const names = new Set(other.map((item) => item.alias || item.name))
    const label = s.alias || s.name
    if (names.has(label)) {
      let i = 2
      while (names.has(label.slice(0, 58) + ' · ' + i)) i++
      const copy = { ...s, alias: label.slice(0, 58) + ' · ' + i }
      applied.current.set(copy, applied.current.get(s) ?? s.params)
      s = copy
    }
    datasets([s, ...other])
    pick(s)
    close()
    showBatch(false)
    go(destination)
    window.scrollTo(0, 0)
    notify('已加载 ' + (s.alias || s.name) + ' · ' + num(s.samples.length) + ' 个样本')
  }
  useEffect(() => {
    const mq = matchMedia('(min-width:901px)')
    const resize = () => {
      if (mq.matches) drawer(false)
    }
    mq.addEventListener('change', resize)
    const navigate = () => {
      setTab(routeNow())
      if (location.hash !== '#paper') showBatch(false)
      drawer(false)
      close()
      window.scrollTo(0, 0)
    }
    window.addEventListener('hashchange', navigate)
    return () => {
      window.removeEventListener('hashchange', navigate)
      mq.removeEventListener('change', resize)
    }
  }, [])
  useEffect(() => {
    if (!mobile) return
    const trigger = document.querySelector<HTMLElement>('.top .hide-desktop')
    document.querySelector<HTMLElement>('.brand-wrap .hide-desktop')?.focus({ preventScroll: true })
    return () => trigger?.focus({ preventScroll: true })
  }, [mobile])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.isComposing) return
      if (e.key === 'Escape' && !dialog) drawer(false)
      if (dialog || document.querySelector('.fullscreen, dialog[open]')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show('search')
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        show('project')
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault()
        passFile(undefined)
        show('import')
      }
      if (e.key === '?' && !['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName))
        show('help')
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [dialog])
  useEffect(() => {
    document.title = tab.name + ' · ADC Studio'
    foldGroup((old) => old.filter((g) => g !== tab.group))
  }, [tab])
  useEffect(() => {
    document.querySelector('.side-nav .current')?.scrollIntoView({ block: 'nearest' })
  }, [tab, compact, mobile, fold])
  const tools = ['fft', 'wave', 'linearity', 'hist', 'decimate', 'tones'].includes(tab.id)
  const [session, reload] = useState(0)
  const snapshot = (template: boolean, compact = false): Snapshot => {
    const files = template ? [] : compact ? [src] : data.filter((s) => s === src || !s.demo)
    return {
      page: tab.id,
      active: files.indexOf(src),
      range: template ? undefined : region,
      options,
      tools: savedTools(template || compact),
      compact: compact ? true : undefined,
      sources: files.map((s) => {
        const params = s === src ? config : (applied.current.get(s) ?? s.params)
        return {
          ...s,
          localFile: compact ? undefined : s.localFile,
          params,
          initialParams: JSON.stringify(params) === JSON.stringify(s.params) ? undefined : s.params,
        }
      }),
      template:
        template && src.capture
          ? {
              capture: {
                ...src.capture,
                warnings: [],
                start: 0,
                end: 0,
                minPeriod: 0,
                maxPeriod: 0,
                deltaPct: 0,
                near: 0,
                count: 0,
                rawCount: 0,
                maxGap: 0,
              },
              params: config,
            }
          : undefined,
    }
  }
  const restore = (next: Snapshot) => {
    loadTools(next.tools)
    applied.current = new WeakMap()
    drafts.current = new WeakMap()
    const files = next.sources.map(({ initialParams, ...saved }) => {
      const s = initialParams ? { ...saved, params: initialParams } : saved
      applied.current.set(s, saved.params)
      return s
    })
    datasets([...files, ...demos.filter((d) => !files.some((s) => s.demo && s.name === d.name))])
    const active = files[next.active]
    pick(active)
    setRegion(next.range)
    setOptions(next.options)
    setTraces([])
    showBatch(false)
    stageFiles(undefined)
    reload((v) => v + 1)
    close()
    go(findTab(next.page).id)
    notify('已加载 ' + (active.alias || active.name) + ' · ' + num(active.samples.length) + ' 个样本')
  }
  const exportMenu = (done: () => void) => (
    <>
      {draft && <strong>导出使用上次已应用的设置</strong>}
      <button
        onClick={() => {
          exportResult(a, 'report')
          done()
        }}
      >
        <FileChartColumn />
        分析报告 · HTML
      </button>
      <button
        onClick={() => {
          exportResult(a, 'stats')
          done()
        }}
      >
        <FileSpreadsheet />
        性能指标 · CSV
      </button>
      <button
        onClick={() => {
          exportResult(a, 'fft')
          done()
        }}
      >
        <AudioGlyph />
        频谱数据 · CSV
      </button>
      <button
        onClick={() => {
          exportResult(a, 'data')
          done()
        }}
      >
        <FileText />
        采样数据 · CSV
      </button>
      {tab.id === 'fft' && (
        <>
          <hr />
          <button
            onClick={() => {
              exportPlot('primary', a, 'png', notify)
              done()
            }}
          >
            <Image />
            频谱图 · PNG
          </button>
          <button
            onClick={() => {
              exportPlot('primary', a, 'paper', notify)
              done()
            }}
          >
            <FileCode />
            白底矢量图 · SVG
          </button>
        </>
      )}
      <hr />
      <button
        onClick={() => {
          go('export')
          done()
        }}
      >
        <FolderOpen />
        打开导出中心
        <ArrowRight />
      </button>
    </>
  )
  return (
    <div
      className={
        'shell' + (compact ? ' collapsed' : '') + (mobile ? ' drawer' : '') + (tight ? ' dense' : '')
      }
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) e.preventDefault()
      }}
      onDrop={(e) => {
        e.preventDefault()
        const file = e.dataTransfer.files[0]
        if (!file || dialog || document.querySelector('dialog[open]')) return
        if (file.name.toLowerCase().endsWith('.adcproj')) {
          passFile(file)
          show('project')
          return
        }
        if (e.dataTransfer.files.length > 1 || tab.id === 'pvt') {
          stageFiles(Array.from(e.dataTransfer.files))
          go('pvt')
          return
        }
        passFile(file)
        show('import')
      }}
    >
      {mobile && (
        <button className="backdrop" tabIndex={-1} aria-label="关闭导航" onClick={() => drawer(false)} />
      )}
      <aside aria-label="ADC Studio 导航" inert={mobile && !!dialog}>
        <div className="brand-wrap">
          <Brand onHome={() => drawer(false)} />
          <IconBtn label="关闭菜单" action={() => drawer(false)} cls="hide-desktop">
            <X />
          </IconBtn>
        </div>
        <nav
          className="side-nav"
          aria-label="工具导航"
          onScroll={(e) =>
            e.currentTarget.style.setProperty('--nav-shift', -e.currentTarget.scrollTop + 'px')
          }
        >
          {groups.map((g) => (
            <div className={'nav-group' + (fold.includes(g.name) ? ' folded' : '')} key={g.name}>
              <button
                className="nav-title"
                aria-expanded={!fold.includes(g.name)}
                onClick={() =>
                  foldGroup((old) =>
                    old.includes(g.name) ? old.filter((v) => v !== g.name) : [...old, g.name],
                  )
                }
              >
                {g.name}
                <ChevronDown />
              </button>
              {g.items.map((t) => (
                <a
                  key={t.id}
                  className={tab.id === t.id ? 'current' : ''}
                  aria-current={tab.id === t.id ? 'page' : undefined}
                  href={'#' + t.id}
                  onClick={() => drawer(false)}
                  aria-label={t.name}
                  title={compact ? undefined : t.name}
                >
                  <t.icon />
                  <span>{t.name}</span>
                </a>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-bottom">
          <button aria-label="工作台设置" title="工作台设置" onClick={() => show('settings')}>
            <Settings />
            <span>工作台设置</span>
            <small>v{version}</small>
          </button>
        </div>
      </aside>
      <main inert={mobile} data-page={tab.id} data-group={tab.group}>
        <header className="top">
          <IconBtn label="切换侧栏" cls="hide-phone" action={() => collapse(!compact)}>
            <PanelLeft />
          </IconBtn>
          <IconBtn label="打开导航" cls="hide-desktop" action={() => drawer(true)}>
            <Menu />
          </IconBtn>
          <i className="separator" />
          <div className="mobile-brand">
            <Brand />
          </div>
          <div className="crumb">
            {tab.group}
            <ChevronRight />
            <b>{tab.name}</b>
          </div>
          <div className="space" />
          <button className="global-search" onClick={() => show('search')} aria-label="搜索工具">
            <Search />
            <span>搜索工具</span>
            <kbd>Ctrl K</kbd>
          </button>
          <button
            className="project-button"
            aria-label="工程与模板"
            title="工程与模板"
            onClick={() => show('project')}
          >
            <FolderOpen />
            <span>工程</span>
          </button>
          <span className="local" title="数据仅在当前浏览器处理">
            <i />
            本地运行
          </span>
          <i className="separator" />
          <AppearanceButton {...appearance} />
          <IconBtn label="使用指南" action={() => show('help')}>
            <CircleHelp />
          </IconBtn>
        </header>
        <div className="content" key={session}>
          <div className="title-row">
            <div className="page-name">
              <h1>{tab.name}</h1>
              <UsageButton key={tab.id} topic={tab.id} title={tab.name} />
              {tools ? (
                <Pop
                  id="datasets"
                  align="left"
                  button={(open) => (
                    <button aria-expanded={open} className="source-name" title={src.note || src.name}>
                      <FileSpreadsheet />
                      <span>{src.alias || src.name}</span>
                      {(src.demo || src.example) && <em>示例</em>}
                      <ChevronDown />
                    </button>
                  )}
                >
                  {(done) => (
                    <>
                      <button
                        onClick={() => {
                          done()
                          show('records')
                        }}
                      >
                        <FolderOpen />
                        管理会话数据{' '}
                        <span>
                          {records.length} / {recordLimit}
                        </span>
                      </button>
                      <hr />
                      {data.map((s, i) => (
                        <button
                          key={i}
                          className={s === src ? 'active' : ''}
                          onClick={() => {
                            pick(s)
                            done()
                          }}
                          title={s.name}
                        >
                          <FileSpreadsheet />
                          <span>
                            {s.alias || s.name}
                            {s.capture && ' · ' + s.capture.signal}
                          </span>
                          {s === src && <Check />}
                        </button>
                      ))}
                      <hr />
                      <button
                        onClick={() => {
                          passFile(undefined)
                          show('import')
                          done()
                        }}
                      >
                        <Upload />
                        导入新数据
                      </button>
                    </>
                  )}
                </Pop>
              ) : (
                <p>{tab.sub}</p>
              )}
            </div>
            {tools && (
              <div className="actions">
                {tab.id === 'fft' && (
                  <Pop
                    button={(open) => (
                      <button className="button" aria-expanded={open}>
                        <Download />
                        导出
                        <ChevronDown className="down" />
                      </button>
                    )}
                  >
                    {exportMenu}
                  </Pop>
                )}
                <button
                  className="button primary"
                  onClick={() => {
                    passFile(undefined)
                    show('import')
                  }}
                >
                  <Upload />
                  导入数据
                </button>
              </div>
            )}
          </div>
          {draft &&
            tab.id !== 'fft' &&
            ['export', 'decimate', 'tones', 'paper', 'pvt', 'wave', 'delay'].includes(tab.id) && (
              <div className="hint pending-tool">
                有未应用的 FFT 设置，分析和导出沿用上次结果。<a href="#fft">返回频谱</a>
              </div>
            )}
          {tab.id === 'fft' ? (
            <Analyzer
              key={revision}
              reimport={() => {
                passFile(src.localFile)
                show('import')
              }}
              a={a}
              sources={data}
              notify={notify}
              draft={draft}
              edit={edit}
              setParams={apply}
              compare={compare}
              onCompare={setCompare}
            />
          ) : tab.id === 'tones' ? (
            <TonesPage key={revision} a={a} add={add} notify={notify} />
          ) : tab.id === 'decimate' ? (
            <FilterPage key={revision} a={a} add={add} notify={notify} />
          ) : tab.id === 'delay' ? (
            <DelayPage
              key={revision}
              a={a}
              add={add}
              open={(again) => {
                passFile(again ? src.localFile : undefined)
                show('import')
              }}
            />
          ) : tab.id === 'pvt' ? (
            <PVTPage
              a={a}
              add={add}
              pending={pendingFiles}
              consumed={() => stageFiles(undefined)}
              open={() => {
                passFile(undefined)
                show('import')
              }}
              publish={(lines) => {
                setTraces(lines)
                showBatch(true)
                go('paper')
              }}
            />
          ) : tab.id === 'paper' ? (
            <PaperPage
              a={a}
              sources={data}
              compare={compare}
              group={traces}
              initialBatch={useBatch}
              notify={notify}
            />
          ) : tab.id === 'export' ? (
            <ExportPage a={a} notify={notify} />
          ) : tab.id === 'wave' ? (
            <ScopePage
              key={revision}
              a={a}
              add={(s) => add(s, 'wave')}
              apply={(start, end, page) => {
                if (page === 'fft') {
                  const next = { ...config, start, n: end - start, frames: 1 }
                  apply(next)
                } else {
                  setRegion([start, end])
                  setOptions((o) => ({ ...o, mode: o.mode === 'dc' ? 'ramp' : o.mode }))
                }
                go(page)
              }}
            />
          ) : tools ? (
            <StaticPage
              key={tab.id + revision}
              linear={tab.id === 'linearity'}
              a={a}
              sources={data}
              notify={notify}
              opts={options}
              change={setOptions}
              range={region}
              clear={() => setRegion(undefined)}
            />
          ) : tab.group === 'SAR ADC 实验室' ? (
            <SarLab key={tab.id} id={tab.id} add={add} notify={notify} analysis={a} />
          ) : tab.group === '辅助设计' ? (
            <DesignTools key={tab.id} id={tab.id} a={a} notify={notify} add={add} />
          ) : tab.group === 'NS-SAR 实验室' ? (
            <StudioTools key={tab.id} id={tab.id} notify={notify} add={add} current={a} />
          ) : (
            <Research
              key={tab.id}
              id={tab.id}
              selected={selected}
              choose={selectPapers}
              notify={notify}
              a={a}
            />
          )}
        </div>
      </main>
      {dialog === 'search' && <SearchBox close={close} />}
      {dialog === 'records' && (
        <RecordsDialog
          records={records}
          active={src}
          pending={incoming?.s}
          close={close}
          pick={(s) => {
            pick(s)
            close()
            if (!tools) go('fft')
          }}
          rename={(s, alias) => {
            const updated = renamed(s, alias)
            applied.current.set(updated, applied.current.get(s) ?? s.params)
            const pending = drafts.current.get(s)
            if (pending) drafts.current.set(updated, pending)
            datasets(data.map((item) => (item === s ? updated : item)))
            if (src === s) source(updated)
            if (compare === s) setCompare(updated)
          }}
          remove={(s) => {
            if (incoming) {
              if (s) add(incoming.s, incoming.destination, s)
              return
            }
            const remaining = data.filter((item) => item.demo || (s && item !== s))
            datasets(remaining)
            if (!remaining.includes(src)) pick(remaining[0])
            else if (compare && !remaining.includes(compare)) setCompare(undefined)
          }}
          backup={() => save(baseName(src.name) + '.adcproj', encodeProject(snapshot(false)))}
        />
      )}
      {dialog === 'project' && (
        <ProjectDialog
          a={a}
          uncommitted={data.filter((item) => drafts.current.has(item)).length}
          build={snapshot}
          add={(s) => add(s, tab.id)}
          manage={() => {
            passFile(undefined)
            show('records')
          }}
          restore={restore}
          notify={notify}
          close={close}
          file={dropFile}
        />
      )}
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'import' && (
        <ImportDialog
          close={close}
          add={(s) => add(s, tools || tab.id === 'delay' || tab.id === 'pvt' ? tab.id : 'fft')}
          current={config}
          file={dropFile}
          previous={dropFile && dropFile === src.localFile ? src : undefined}
        />
      )}
      {dialog === 'settings' && (
        <Modal title="工作台设置" usage="settings" close={close} icon={<Settings />}>
          <div className="settings">
            <h4>工作台外观</h4>
            <AppearancePicker {...appearance} />
            <h4>布局</h4>
            <Toggle name="收起桌面侧栏" checked={compact} change={collapse} />
            <Toggle name="紧凑布局" checked={tight} change={condense} />
            <div className="hint">
              <ShieldCheck />
              计算在本地完成。仅保存外观和布局偏好，刷新前请通过「工程」保存本次数据和分析设置。
            </div>
            <h4>键盘快捷键</h4>
            {[
              ['搜索工具', 'Ctrl K'],
              ['导入数据', 'Ctrl O'],
              ['工程与模板', 'Ctrl S'],
              ['使用指南', '?'],
              ['关闭弹窗或全屏', 'Esc'],
            ].map(([name, key]) => (
              <div className="shortcut" key={key}>
                {name}
                <kbd>{key}</kbd>
              </div>
            ))}
            <button className="button" onClick={() => show('help')}>
              <CircleHelp />
              使用指南与版本信息
            </button>
          </div>
        </Modal>
      )}
      {toast && (
        <div className="toast" role="status">
          <Check />
          {toast}
        </div>
      )}
    </div>
  )
}
function AudioGlyph() {
  return <Activity />
}
createRoot(document.getElementById('root')!).render(<App />)

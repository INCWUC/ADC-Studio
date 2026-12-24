import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Activity,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Download,
  ExternalLink,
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
import { IconBtn, Modal, Pop, Toggle } from './ui'
import { Analyzer } from './analyzer'
import { exportPlot } from './spectrum'
import { ImportDialog } from './import'
import { exportResult, ExportPage } from './exports'
import { SignalTools, DesignTools } from './design'
import { StudioTools } from './studio'
import { Research } from './research'
import { DelayPage } from './delay'
import { PVTPage } from './pvt'
import { PaperPage } from './paper'
import type { Trace } from './figure'

declare const STUDIO_LICENSES: string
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
function Brand() {
  return (
    <a className="brand" href="#fft" aria-label="ADC Studio 首页">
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
    <Modal title="搜索工具" close={close}>
      <div
        className="search-dialog"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            move((pos + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % Math.max(1, list.length))
          }
          if (e.key === 'Enter' && list[pos]) {
            go(list[pos].id)
            close()
          }
        }}
      >
        <label className="search-input">
          <Search />
          <input
            ref={ref}
            placeholder="输入工具名称或关键词，如 NTF、噪声、FFT"
            value={q}
            onChange={(e) => {
              query(e.target.value)
              move(0)
            }}
          />
        </label>
        <div className="results">
          {list.map((t, i) => (
            <button
              className={pos === i ? 'current' : ''}
              key={t.id}
              id={'search-' + i}
              onMouseMove={() => move(i)}
              onClick={() => {
                go(t.id)
                close()
              }}
            >
              <t.icon />
              {t.name}
              <span>{t.group}</span>
              <ArrowRight />
            </button>
          ))}
          {!list.length && <p>未匹配到工具，请尝试其他关键词。</p>}
        </div>
      </div>
    </Modal>
  )
}
function Help({ close }: { close: () => void }) {
  return (
    <Modal title="使用指南" close={close} wide>
      <div className="help">
        <h3>从一段码流开始</h3>
        <p>
          工作台自带三组合成码流。点击标题旁的文件名切换数据，或直接拖入
          CSV、VCSV、TXT、TSV、MAT。文件格式可自动识别或手动选择。ViVA 窗口中选定信号后使用 Trace →
          Export，部分版本为 Trace → Save。保留完整的时间轴。每条独立 X/Y 波形会按自己的时间列计算。
        </p>
        <h3>从 Cadence 瞬态波形取样</h3>
        <p>
          已按转换时钟保存的数据选择逐行取样。自适应步长波形请设定转换采样率，或选 CLK / EOC
          的触发边沿并设置延时。检查预览中的采样点是否位于稳定区间。逻辑总线码字采用前值保持。在源文件名称下方点击「重新取样」可修改设置。
        </p>
        <h3>查看频谱</h3>
        <p>
          悬停读取频点，单击锁定，横向拖动放大，双击重置。点击 PSD 切换为功率谱密度。修改窗函数、点数和 OSR
          后点击「应用并分析」。在「高级设置」可指定基波、设定带宽、跳过启动段、分段平均或叠加其他数据。点击谐波或杂散的频点可在图中定位。
        </p>
        <h3>动态指标的计算口径</h3>
        <p>
          适用于低通单音测试。每段扣除加权均值，取各段的线性功率平均。频谱按窗的相干增益修正，功率按窗能量修正。基波可选全谱最强峰、带内最强峰或指定频率。默认积分区间为矩形窗中心点，Hann
          和 Hamming 窗 ±2 点，四项和七项 Blackman-Harris 窗分别为 ±4 和 ±7 点。OSR 限定积分带宽，不执行抽取。
        </p>
        <p>
          SNDR 包含所有带内非基波失真与噪声。SNR 排除指定阶数以内可分离的谐波。THD
          按折叠到带内的指定谐波相对于基波计算。ENOB
          未做输入幅度补偿。多音、信号过弱、非相干或谐波重叠时仅供初筛。
        </p>
        <h3>版本与数据</h3>
        <p>
          v0.3 ·
          本地单文件版。计算器、架构与误差模型用于早期估算和教学，不能替代晶体管级或流片验证。研究工具收录 B.
          Murmann 的{' '}
          <a href="https://github.com/bmurmann/ADC-survey" target="_blank" rel="noreferrer">
            ADC Performance Survey 1997–2026 <ExternalLink />
          </a>{' '}
          公开数据。
          <a
            href="https://www.analog.com/en/resources/app-notes/an-1393.html"
            target="_blank"
            rel="noreferrer"
          >
            动态参数参考 <ExternalLink />
          </a>
        </p>
        <h3>扫描、批量分析与论文绘图</h3>
        <p>
          导入时选择固定采样率或时钟边沿，在「采样延时扫描」比较取样位置。进入「PVT 批量分析」可复用当前取样和
          FFT 设置，勾选多个工况后送入「论文绘图」。在频谱下方打开「智能诊断」查看依据和复核建议。
        </p>
        <details>
          <summary>项目许可、第三方许可与数据来源</summary>
          <pre>{STUDIO_LICENSES}</pre>
        </details>
      </div>
    </Modal>
  )
}

function App() {
  const [tab, setTab] = useState(routeNow)
  const [compact, collapse] = usePref('compact'),
    [tight, condense] = usePref('dense')
  const [mobile, drawer] = useState(false),
    [fold, foldGroup] = useState<string[]>([])
  const [dialog, show] = useState(''),
    [toast, tell] = useState('')
  const [data, datasets] = useState<Source[]>(demos)
  const [traces, setTraces] = useState<Trace[]>([])
  const [pendingFiles, stageFiles] = useState<File[]>()
  const [useBatch, showBatch] = useState(false)
  const [src, source] = useState(demos[0]),
    [config, setParams] = useState(demos[0].params)
  const applied = useRef(new WeakMap<Source, Params>())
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
    passFile(undefined)
  }
  const pick = (s: Source) => {
    source(s)
    setRevision((v) => v + 1)
    setParams(applied.current.get(s) ?? s.params)
    setCompare(undefined)
  }
  const add = (s: Source, destination = 'fft') => {
    datasets((list) => [s, ...list.filter((k) => !k.demo).slice(0, 7), ...demos])
    pick(s)
    close()
    showBatch(false)
    go(destination)
    window.scrollTo(0, 0)
    notify('已加载 ' + s.name + ' · ' + num(s.samples.length) + ' 个样本')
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
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !dialog) drawer(false)
      if (dialog || document.querySelector('.fullscreen')) return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        show('search')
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
    document.querySelector('.side-nav .current')?.scrollIntoView({ block: 'nearest' })
  }, [tab])
  const tools = tab.id === 'fft' || tab.id === 'wave' || tab.id === 'linearity' || tab.id === 'hist'
  const exportMenu = (done: () => void) => (
    <>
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
        if (!file || dialog) return
        if (e.dataTransfer.files.length > 1 || tab.id === 'pvt') {
          stageFiles(Array.from(e.dataTransfer.files))
          go('pvt')
          return
        }
        passFile(file)
        show('import')
      }}
    >
      {mobile && <button className="backdrop" aria-label="关闭导航" onClick={() => drawer(false)} />}
      <aside aria-label="ADC Studio 导航">
        <div className="brand-wrap">
          <Brand />
          <IconBtn label="关闭菜单" action={() => drawer(false)} cls="hide-desktop">
            <X />
          </IconBtn>
        </div>
        <nav className="side-nav" aria-label="工具导航">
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
                  title={t.name}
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
            <small>v0.3</small>
          </button>
        </div>
      </aside>
      <main inert={mobile}>
        <header className="top">
          <IconBtn label="切换侧栏" cls="hide-phone" action={() => collapse(!compact)}>
            <PanelLeft />
          </IconBtn>
          <IconBtn label="打开导航" cls="hide-desktop" action={() => drawer(true)}>
            <Menu />
          </IconBtn>
          <i className="separator" />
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
          <span className="local" title="数据仅在当前浏览器处理">
            <i />
            本地运行
          </span>
          <i className="separator" />
          <IconBtn label="使用指南" action={() => show('help')}>
            <CircleHelp />
          </IconBtn>
        </header>
        <div className="content">
          <div className="title-row">
            <div className="page-name">
              <h1>{tab.name}</h1>
              {tools ? (
                <Pop
                  id="datasets"
                  align="left"
                  button={(open) => (
                    <button aria-expanded={open} className="source-name" title={src.note || src.name}>
                      <FileSpreadsheet />
                      <span>{src.name}</span>
                      {(src.demo || src.example) && <em>示例</em>}
                      <ChevronDown />
                    </button>
                  )}
                >
                  {(done) => (
                    <>
                      <strong>当前会话的数据</strong>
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
                            {s.name}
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
              setParams={(p) => {
                applied.current.set(src, p)
                setParams(p)
              }}
              compare={compare}
              onCompare={setCompare}
            />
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
          ) : tools ? (
            <SignalTools key={tab.id + data.indexOf(src)} id={tab.id} a={a} notify={notify} />
          ) : tab.group === '辅助设计' ? (
            <DesignTools key={tab.id} id={tab.id} a={a} notify={notify} add={add} />
          ) : tab.group === 'NS-SAR 实验室' ? (
            <StudioTools key={tab.id} id={tab.id} notify={notify} add={add} />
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
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'import' && (
        <ImportDialog
          close={close}
          add={(s) => add(s, tab.id === 'delay' || tab.id === 'pvt' ? tab.id : 'fft')}
          current={config}
          file={dropFile}
          previous={dropFile && dropFile === src.localFile ? src : undefined}
        />
      )}
      {dialog === 'settings' && (
        <Modal title="工作台设置" close={close}>
          <div className="settings">
            <Toggle name="收起桌面侧栏" checked={compact} change={collapse} />
            <Toggle name="紧凑布局" checked={tight} change={condense} />
            <div className="hint">
              <ShieldCheck />
              计算在本地完成。仅保存布局偏好，刷新页面会清除本次导入的样本和实验参数。
            </div>
            <h4>键盘快捷键</h4>
            {[
              ['搜索工具', 'Ctrl K'],
              ['导入数据', 'Ctrl O'],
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

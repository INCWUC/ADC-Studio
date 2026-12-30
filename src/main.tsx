import { useNavigation, settingsBody, workspacePage, toolSearch, useRecords } from '../_build/adc-view.mjs'
import { useMemo, useState } from 'react'
import { version } from '../package.json'
import { createRoot } from 'react-dom/client'
import { Settings } from 'lucide-react'
import { type Source, makeDemo, analyze, num } from './dsp'
import { findTab, routes } from './nav'
import { Modal, UsageButton, save, baseName, savedTools, loadTools } from './ui'
import { Analyzer } from './analyzer'
import { FilterPage } from './filterPage'
import { TonesPage } from './tonesPage'
import { exportPlot } from './spectrum'
import { Help } from './guide'
import { ImportDialog } from './import'
import { exportResult, ExportPage } from './exports'
import { ProjectDialog } from './projectDialog'
import { encodeProject, type Snapshot } from './project'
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
export function go(id: string) {
  location.hash = id
}
function SearchBox({ close }: { close: () => void }) {
  const content = toolSearch(routes, (id) => {
    go(id)
    close()
  })
  return (
    <Modal title="搜索工具" usage="search" close={close}>
      {content}
    </Modal>
  )
}
function App() {
  const [options, setOptions] = useState(defaultDensity)
  const [region, setRegion] = useState<[number, number]>()
  const book = useRecords(demos)
  const { data, records, src, config, draft, apply, edit } = book
  const [incoming, hold] = useState<{ s: Source; destination: string }>()
  const [traces, setTraces] = useState<Trace[]>([])
  const [pendingFiles, stageFiles] = useState<File[]>()
  const [useBatch, showBatch] = useState(false)

  const [compare, setCompare] = useState<Source>()
  const nav = useNavigation(routes, version, (id) => {
    if (id !== 'paper') showBatch(false)
    hold(undefined)
  })
  const { tab, tools, dialog, show, file: dropFile, pass: passFile, notify } = nav
  const [revision, setRevision] = useState(0)
  const [selected, selectPapers] = useState<number[]>([])
  const a = useMemo(() => analyze(src, config), [src, config])
  const close = () => {
    show('')
    hold(undefined)
    passFile(undefined)
  }
  const activate = (s: Source) => {
    setRegion(undefined)
    setOptions((o) => ({ ...o, bits: Math.max(2, Math.min(16, s.bits ?? o.bits)), known: false }))
    setRevision((v) => v + 1)
    setCompare(undefined)
  }
  const pick = (s: Source) => {
    book.pick(s)
    activate(s)
  }
  const add = (s: Source, destination = 'fft', replace?: Source) => {
    const next = book.add(s, replace)
    if (!next) {
      hold({ s, destination })
      passFile(undefined)
      show('records')
      return
    }
    activate(next)
    close()
    showBatch(false)
    go(destination)
    window.scrollTo(0, 0)
    notify('已加载 ' + (next.alias || next.name) + ' · ' + num(next.samples.length) + ' 个样本')
  }
  const [session, reload] = useState(0)
  const snapshot = (template: boolean, compact = false): Snapshot => {
    const selection = book.snapshot(template, compact, (s, params, changed) => ({
      ...s,
      localFile: compact ? undefined : s.localFile,
      params,
      initialParams: changed ? s.params : undefined,
    }))
    return {
      page: tab.id,
      active: selection.active,
      range: template ? undefined : region,
      options,
      tools: savedTools(template || compact),
      compact: compact ? true : undefined,
      sources: selection.sources,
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
    const files = next.sources.map(({ initialParams, ...saved }) =>
      initialParams ? { ...saved, params: initialParams } : saved,
    )
    const active = book.restore(
      files,
      next.sources.map((s) => s.params),
      next.active,
    )
    activate(active)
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

  const content =
    tab.id === 'fft' ? (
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
      <Research key={tab.id} id={tab.id} selected={selected} choose={selectPapers} notify={notify} a={a} />
    )
  const overlays = (
    <>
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
            book.rename(s, updated)
            if (compare === s) setCompare(updated)
          }}
          remove={(s) => {
            if (incoming) {
              if (s) add(incoming.s, incoming.destination, s)
              return
            }
            const { sources, active } = book.remove(s)
            if (sources[active] !== src) activate(sources[active])
            else if (compare && !sources.includes(compare)) setCompare(undefined)
          }}
          backup={() => save(baseName(src.name) + '.adcproj', encodeProject(snapshot(false)))}
        />
      )}
      {dialog === 'project' && (
        <ProjectDialog
          a={a}
          uncommitted={book.dirty}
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
          {settingsBody(nav)}
        </Modal>
      )}
    </>
  )
  return workspacePage({
    nav,
    data,
    current: src,
    records: records.length,
    example: !!(src.demo || src.example),
    draft: !!draft,
    session,
    pick,
    stage: stageFiles,
    content,
    overlays,
    usage: <UsageButton key={tab.id} topic={tab.id} title={tab.name} />,
    download(kind) {
      if (kind === 'png' || kind === 'paper') exportPlot('primary', a, kind, notify)
      else exportResult(a, kind)
    },
  })
}
createRoot(document.getElementById('root')!).render(<App />)

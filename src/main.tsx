import { useStudio, settingsBody, workspacePage, toolSearch } from '../_build/adc-view.mjs'
import { version } from '../package.json'
import { createRoot } from 'react-dom/client'
import { Settings } from 'lucide-react'
import { makeDemo, analyze } from './dsp'
import { routes } from './nav'
import { Modal, UsageButton, save, baseName } from './ui'
import { Analyzer } from './analyzer'
import { FilterPage } from './filterPage'
import { TonesPage } from './tonesPage'
import { exportPlot } from './spectrum'
import { Help } from './guide'
import { ImportDialog } from './import'
import { exportResult, ExportPage } from './exports'
import { ProjectDialog } from './projectDialog'
import { encodeProject } from './project'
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
// React mounts the active tool and browser dialogs. Applied parameters,
// selection, view transitions and snapshot contents live in MoonBit.
function App() {
  const studio = useStudio({ demos, routes, version, defaults: defaultDensity, analyze, renamed })
  const {
    nav,
    book,
    a,
    compare,
    setCompare,
    close,
    revision,
    incoming,
    options,
    region,
    selected,
    selectPapers,
    session,
    pick,
    add,
    traces,
    pendingFiles,
  } = studio
  const { data, records, src, config, draft, apply, edit } = book
  const { tab, tools, dialog, show, file: dropFile, pass: passFile, notify } = nav
  const snapshot = (template: boolean, compact = false) => studio.snapshot(template, compact)
  const content =
    tab.id === 'fft' ? (
      <Analyzer
        key={revision}
        reimport={() => studio.open_data(true)}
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
      <DelayPage key={revision} a={a} add={add} open={studio.open_data} />
    ) : tab.id === 'pvt' ? (
      <PVTPage
        a={a}
        add={add}
        pending={pendingFiles}
        consumed={studio.consumed}
        open={() => studio.open_data(false)}
        publish={studio.publish}
      />
    ) : tab.id === 'paper' ? (
      <PaperPage
        a={a}
        sources={data}
        compare={compare}
        group={traces}
        initialBatch={studio.batch}
        notify={notify}
      />
    ) : tab.id === 'export' ? (
      <ExportPage a={a} notify={notify} />
    ) : tab.id === 'wave' ? (
      <ScopePage key={revision} a={a} add={(s) => add(s, 'wave')} apply={studio.apply_range} />
    ) : tools ? (
      <StaticPage
        key={tab.id + revision}
        linear={tab.id === 'linearity'}
        a={a}
        sources={data}
        notify={notify}
        opts={options}
        change={studio.setOptions}
        range={region}
        clear={studio.clear}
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
          pending={incoming}
          close={close}
          pick={studio.switch_record}
          rename={studio.rename}
          remove={studio.remove}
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
          restore={studio.restore}
          notify={notify}
          close={close}
          file={dropFile}
        />
      )}
      {dialog === 'help' && <Help close={close} />}
      {dialog === 'import' && (
        <ImportDialog
          close={close}
          add={studio.imported}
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
    stage: studio.stage,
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

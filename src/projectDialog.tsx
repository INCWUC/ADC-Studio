import { FolderOpen } from 'lucide-react'
import { projectDialog } from '../_build/adc-view.mjs'
import type { Analysis, Source } from './dsp'
import { type Snapshot, decodeProject, prepareProject, encodeProject } from './project'
import { Modal, baseName, save, type Notify } from './ui'
import { startJob } from './jobs'
import type { Benchmark } from './benchmark'
export function ProjectDialog({
  a,
  build,
  restore,
  add,
  manage,
  uncommitted,
  close,
  notify,
  file,
}: {
  a: Analysis
  build: (template: boolean, compact?: boolean) => Snapshot
  restore: (s: Snapshot) => void
  add: (s: Source) => void
  manage: () => void
  uncommitted: number
  close: () => void
  notify: Notify
  file?: File
}) {
  const source = a.source
  const content = projectDialog({
    source,
    origin: build,
    base: baseName(source.name),
    fs: a.p.fs,
    n: a.p.n,
    dirty: uncommitted,
    captured: !!source.capture,
    file,
    manage,
    notify,
    restore,
    prepare(compact) {
      let spec: ReturnType<typeof prepareProject> | undefined
      let problem = ''
      const store = (template: boolean, name: string) => {
        try {
          const blob = template ? encodeProject(build(true)) : spec?.toBlob()
          if (!blob) throw Error(problem)
          save(name, blob)
          return { size: blob.size, issue: '' }
        } catch (e) {
          return { size: 0, issue: (e as Error).message }
        }
      }
      try {
        const state = build(false, compact)
        const tools = state.tools
        spec = prepareProject(state)
        return {
          size: spec.size,
          issue: '',
          save: store,
          sources: state.sources.length,
          raw: !!source.localFile,
          benchmark: !!((tools['map-benchmark'] as Benchmark | undefined)?.design || tools['map-query']),
          batch: !!tools['pvt-data'],
          laboratory: !!(tools['sar-training'] || tools['sar-validation'] || tools['sar-alignment']),
        }
      } catch (e) {
        problem = (e as Error).message
        return {
          size: 0,
          issue: problem,
          save: store,
          sources: 0,
          raw: false,
          benchmark: false,
          batch: false,
          laboratory: false,
        }
      }
    },
    async open(file, done, failed) {
      try {
        const snapshot = await decodeProject(file)
        const active = snapshot.sources[snapshot.active]
        done({
          snapshot,
          template: !!snapshot.template,
          compact: !!snapshot.compact,
          label: snapshot.template?.capture.signal ?? (active.alias || active.name),
        })
      } catch (e) {
        failed((e as Error).message)
      }
    },
    replace(file, pending, failed) {
      try {
        const state = pending?.snapshot ?? build(true)
        if (!state.template) throw Error('当前没有可用的分析模板。')
        return startJob(
          { type: 'replace', plan: state.template, file },
          (m) => {
            if (m.type !== 'loaded') return
            const next = { ...m.source, localFile: file }
            if (pending) restore({ ...state, template: undefined, sources: [next], active: 0 })
            else add(next)
          },
          failed,
        )
      } catch (e) {
        failed((e as Error).message)
        return () => {}
      }
    },
  })
  return (
    <Modal title="工程与模板" usage="project" close={close} icon={<FolderOpen />}>
      {content}
    </Modal>
  )
}

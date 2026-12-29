import { useEffect, useState, useRef, useMemo } from 'react'
import { FolderOpen, Download, FileInput, Layers } from 'lucide-react'
import { type Analysis, type Source, num, hz } from './dsp'
import { type Snapshot, decodeProject, prepareProject, encodeProject } from './project'
import { Modal, bytes, baseName, save, Toggle, type Notify } from './ui'
import { useJob } from './jobs'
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
  const input = useRef<HTMLInputElement>(null),
    replace = useRef<HTMLInputElement>(null)
  const [pending, preview] = useState<Snapshot>(),
    [reading, wait] = useState(false)
  const { run, busy, error, warn } = useJob()
  const s = a.source
  const [compact, slim] = useState(false)
  const plan = useMemo(() => {
    try {
      const state = build(false, compact)
      const canSlim =
        compact ||
        state.sources.length > 1 ||
        s.localFile ||
        (state.tools['map-benchmark'] as Benchmark | undefined)?.design ||
        state.tools['map-query'] ||
        ['pvt-data', 'sar-training', 'sar-validation', 'sar-alignment'].some((key) => state.tools[key])
      return { spec: prepareProject(state), canSlim: !!canSlim }
    } catch (e) {
      return { issue: (e as Error).message, canSlim: true }
    }
  }, [build, compact, s])
  const store = (template: boolean) => {
    try {
      if (!template && !plan.spec) throw Error(plan.issue)
      const blob = template ? encodeProject(build(true)) : plan.spec!.toBlob()
      save(baseName(s.name) + (template ? '_template' : compact ? '_compact' : '') + '.adcproj', blob)
      notify('已保存' + (template ? '模板' : compact ? '精简工程' : '工程') + ' · ' + bytes(blob.size))
    } catch (e) {
      warn((e as Error).message)
    }
  }
  const open = async (f: File) => {
    wait(true)
    warn('')
    preview(undefined)
    try {
      preview(await decodeProject(f))
    } catch (e) {
      warn('打开失败。' + (e as Error).message)
    } finally {
      wait(false)
    }
  }
  useEffect(() => {
    if (file) void open(file)
  }, [file])
  const swap = (f: File) => {
    const next = pending ?? build(true)
    run({ type: 'replace', plan: next.template!, file: f }, (m) => {
      if (m.type === 'loaded') {
        const src = { ...m.source, localFile: f }
        if (!pending) add(src)
        else restore({ ...next, template: undefined, sources: [src], active: 0 })
      }
    })
  }
  return (
    <Modal title="工程与模板" usage="project" close={close} icon={<FolderOpen />}>
      <div className="stack project-files">
        <div>
          <div className="records-head">
            <h3>{s.alias || s.name}</h3>
            <button className="plain" disabled={busy || reading} onClick={manage}>
              管理会话数据
            </button>
          </div>
          <p className="lab-note">
            {num(s.samples.length)} 个样本 · {hz(a.p.fs)} · FFT {num(a.p.n)} 点
          </p>
        </div>
        {uncommitted > 0 && (
          <p className="hint warning">
            有 {uncommitted} 组波形的 FFT 设置尚未应用。工程和模板只保存上次已应用的参数。
          </p>
        )}
        <div className="project-size">
          <span aria-live="polite">
            <Layers />
            {compact ? '精简工程' : '完整工程'}{' '}
            {plan.spec && <b title={num(plan.spec.size) + ' 字节'}>{bytes(plan.spec.size)}</b>}
          </span>
          {plan.canSlim && <Toggle name="精简保存" checked={compact} change={slim} />}
        </div>
        {plan.issue && (
          <div className="error-text" role="alert">
            {plan.issue}
          </div>
        )}
        <div className="lab-actions">
          <button className="button primary" disabled={!plan.spec} onClick={() => store(false)}>
            <Download />
            {compact ? '保存精简工程' : '保存工程'}
          </button>
          <button className="button" disabled={!s.capture} onClick={() => store(true)}>
            <Layers />
            保存模板
          </button>
        </div>
        <p className="lab-note">
          {compact
            ? '精简工程只保留当前码流、时间戳与设置。其他码流、原始文件、PVT 结果、实验室输入和性能地图设置将省略。重新取样时需另选原始文件。'
            : '完整工程包含当前会话的码流、原始文件、PVT 结果、取样与绘图设置、SAR 和 NS-SAR 设计，以及性能地图的设计点和筛选条件。内置示例按需重建。'}
          工程未经加密。模板只保存配置，导入波形后可用。
        </p>
        <input
          type="file"
          hidden
          aria-label="选择工程文件"
          accept=".adcproj"
          ref={input}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void open(f)
            e.target.value = ''
          }}
        />
        <input
          type="file"
          hidden
          aria-label="选择替换波形"
          ref={replace}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) swap(f)
            e.target.value = ''
          }}
        />
        <div className="lab-actions">
          <button className="button" disabled={busy || reading} onClick={() => input.current?.click()}>
            <FolderOpen />
            打开工程或模板
          </button>
          {!pending && (
            <button
              className="button"
              disabled={!s.capture || busy || reading}
              onClick={() => replace.current?.click()}
            >
              <FileInput />
              替换波形
            </button>
          )}
        </div>
        <p className="lab-note">支持拖入 .adcproj。替换时按信号名匹配列，沿用本次取样和 FFT 设置。</p>
        {(busy || reading) && <progress />}
        {pending && (
          <div className="code-read">
            <strong>
              {pending.template
                ? '分析模板 · ' + pending.template.capture.signal
                : (pending.compact ? '精简工程 · ' : '完整工程 · ') +
                  (pending.sources[pending.active].alias || pending.sources[pending.active].name)}
            </strong>
            <p>加载后将替换当前会话。请先保存需要保留的数据。</p>
            <button
              className="button"
              disabled={busy}
              onClick={() => (pending.template ? replace.current?.click() : restore(pending))}
            >
              {pending.template ? '选择波形并应用模板' : '恢复工程'}
            </button>
            <button className="plain" disabled={busy} onClick={() => preview(undefined)}>
              取消加载
            </button>
          </div>
        )}
        {error && (
          <div className="error-text" role="alert">
            {error}
          </div>
        )}
      </div>
    </Modal>
  )
}

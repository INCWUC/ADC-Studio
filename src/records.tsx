import { useState, useMemo } from 'react'
import { Download, Layers } from 'lucide-react'
import { type Source, num, hz, capturedRate } from './dsp'
import { Modal, bytes, baseName } from './ui'
import { recordLimit } from './project'

// A selection retains only small tokens. Removing a record releases its
// waveform, and a rename keeps the token without copying the buffers.
const ids = new WeakMap<Source, symbol>()
function token(s: Source) {
  if (!ids.has(s)) ids.set(s, Symbol())
  return ids.get(s)!
}
export function recordInfo(s: Source, index: number) {
  return {
    token: token(s),
    index,
    label: s.alias || s.name,
    name: baseName(s.name),
    bits: s.bits || 0,
    demo: !!s.demo,
    length: s.samples.length,
  }
}
export function renamed(s: Source, alias: string) {
  const next = { ...s, alias: alias || undefined }
  ids.set(next, token(s))
  return next
}
export function useCompared(options: Source[], initial?: Source) {
  const [keys, choose] = useState(() => (initial ? [token(initial)] : []))
  const live = useMemo(() => keys.flatMap((key) => options.filter((s) => token(s) === key)), [keys, options])
  return [live, (items: Source[]) => choose(items.map(token))] as const
}
function usage(data: Source[]) {
  const files = new Set<File>(),
    buffers = new Set<Float64Array>()
  let fileSize = 0,
    sampleSize = 0
  for (const s of data) {
    if (s.localFile && !files.has(s.localFile)) {
      files.add(s.localFile)
      fileSize += s.localFile.size
    }
    for (const block of [s.samples, s.times])
      if (block && !buffers.has(block)) {
        buffers.add(block)
        sampleSize += block.byteLength
      }
  }
  return { fileSize, sampleSize }
}
export function RecordsDialog({
  records,
  active,
  pending,
  close,
  pick,
  remove,
  rename,
  backup,
}: {
  records: Source[]
  active: Source
  pending?: Source
  close: () => void
  pick: (s: Source) => void
  remove: (s?: Source) => void
  rename: (s: Source, alias: string) => void
  backup: () => void
}) {
  const [target, ask] = useState<Source | 'all'>()
  const [editing, edit] = useState<Source>()
  const [message, tell] = useState('')
  const [name, type] = useState('')
  const { fileSize, sampleSize } = usage(records)
  const duplicate = records.some(
    (s) => s !== editing && (s.alias || s.name) === (name.trim() || editing?.name),
  )
  const confirm = (s?: Source) => (
    <>
      <button className="button sm" onClick={() => ask(undefined)}>
        取消
      </button>
      <button
        className="button sm remove"
        onClick={() => {
          ask(undefined)
          remove(s)
        }}
      >
        {pending ? '确认替换' : s ? '确认移除' : '确认清空'}
      </button>
    </>
  )
  return (
    <Modal
      title={pending ? '选择要替换的数据' : '管理会话数据'}
      usage="records"
      close={close}
      wide
      icon={<Layers />}
    >
      <div className="records">
        <div className="records-head">
          <strong>
            会话数据 {records.length} / {recordLimit}
          </strong>
          <span>
            样本与时间轴 {bytes(sampleSize)}　源文件 {bytes(fileSize)}
          </span>
        </div>
        <div className="session-meter" aria-hidden="true">
          {Array.from({ length: recordLimit }, (_, i) => (
            <i key={i} className={i < records.length ? 'taken' : ''} />
          ))}
        </div>
        {pending ? (
          <p className="hint warning">
            会话已满。要加入「{pending.name}」，请先选一组旧数据替换。取消将保留现有数据。
          </p>
        ) : (
          <p className="small-note">
            仅管理本次会话的波形。移除不会删除磁盘文件。大小按共享数据去重，不含内置示例和独立批量任务。
          </p>
        )}
        {!records.length && (
          <p className="hint">还没有添加数据。导入波形或把仿真结果送到频谱分析后，可在这里管理。</p>
        )}
        <div className="record-list">
          {records.map((s, i) => (
            <div key={i} className={'record' + (target === s ? ' chosen' : '')}>
              <div className="record-info">
                <strong title={s.name}>
                  {s === active && <em>当前</em>}
                  {s.alias || s.name}
                </strong>
                <span title={s.note}>
                  {s.alias && !s.alias.startsWith(s.name + ' · ') && s.name + ' · '}
                  {s.capture ? s.capture.signal + ' · ' : ''}
                  {num(s.samples.length)} 点 · {hz(capturedRate(s))} ·{' '}
                  {bytes(s.samples.byteLength + (s.times?.byteLength || 0) + (s.localFile?.size || 0))}
                </span>
              </div>
              {editing === s ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!duplicate) {
                      rename(s, name.trim())
                      edit(undefined)
                    }
                  }}
                >
                  <input
                    autoFocus
                    value={name}
                    maxLength={64}
                    aria-label="数据别名"
                    placeholder="留空恢复原名"
                    onChange={(e) => type(e.target.value)}
                  />
                  <button className="plain" type="button" onClick={() => edit(undefined)}>
                    取消
                  </button>
                  <button className="button sm primary" disabled={duplicate}>
                    保存别名
                  </button>
                  {duplicate && <span role="alert">此名称已在使用</span>}
                </form>
              ) : target === s ? (
                confirm(s)
              ) : (
                <>
                  {!pending && (
                    <>
                      {s !== active && (
                        <button className="plain" onClick={() => pick(s)}>
                          切换
                        </button>
                      )}
                      <button
                        className="plain"
                        onClick={() => {
                          ask(undefined)
                          edit(s)
                          type(s.alias || '')
                        }}
                      >
                        改名
                      </button>
                    </>
                  )}
                  <button
                    className="plain"
                    onClick={() => {
                      edit(undefined)
                      ask(s)
                    }}
                  >
                    {pending ? '替换这组' : '移除'}
                  </button>
                </>
              )}
            </div>
          ))}
        </div>
        {message && (
          <p role="status" className="small-note">
            {message}
          </p>
        )}
        <div className="records-head">
          {target === 'all' ? (
            <>
              <span>移除全部 {records.length} 组会话数据？</span>
              {confirm()}
            </>
          ) : (
            <>
              {records.length > 0 && (
                <button
                  className="plain"
                  onClick={() => {
                    try {
                      backup()
                      tell(pending ? '已生成当前工程备份，待添加的数据未写入。' : '已生成当前工程备份。')
                    } catch (e) {
                      tell((e as Error).message)
                    }
                  }}
                >
                  <Download />
                  备份当前工程
                </button>
              )}
              {!pending && records.length > 1 && (
                <button
                  className="plain"
                  onClick={() => {
                    edit(undefined)
                    ask('all')
                  }}
                >
                  全部移除
                </button>
              )}
              <button className="button sm" onClick={close}>
                {pending ? '取消添加' : '完成'}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}

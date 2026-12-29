import {
  captureFields,
  capturePreview,
  importDialog,
  type ReaderEvents,
  type LocalReader,
} from '../_build/adc-view.mjs'
import { useMemo } from 'react'
import { FileSpreadsheet } from 'lucide-react'
import { formats, formatTitle, type Format } from './cadence'
import {
  timeScales,
  modeNames,
  samplingNames,
  type CaptureSettings,
  type FileInfo,
  type InspectResult,
} from './capture'
import { cadenceSample, examples } from './cadenceExamples'
import { type Source, type Params, winTypes, windowNames, defaults } from './dsp'
import { Modal } from './ui'
import { workerURL } from './jobs'
type Props = { file?: File; previous?: Source; add: (s: Source) => void; close: () => void; current: Params }
type Selection = { file: File; fmt: Format; example: boolean; settings?: CaptureSettings }
type Update = (update: Partial<CaptureSettings>) => void
const options = (items: Record<string, string>) =>
  Object.entries(items).map(([value, label]) => ({ value, label }))
const modes = options(modeNames),
  sampling = options(samplingNames)
const windows = winTypes.map((value) => ({ value, label: windowNames[value] }))
const time_units = timeScales.map(([unit, label]) => ({ value: String(unit), label }))
function Preview({
  view,
  seek,
  locked,
}: {
  view: InspectResult
  seek: (n: number) => void
  locked: boolean
}) {
  const { meta } = view
  return capturePreview(view, meta.clock ?? '', meta.method, meta.deltaPct, seek, locked)
}
function Fields({
  info,
  s,
  change,
  reset,
}: {
  info: FileInfo
  s: CaptureSettings
  change: Update
  reset: () => void
}) {
  const columns = useMemo(
    () => info.channels.map((c) => ({ ...c, kind: c.kind ?? 'real', fs: c.fs ?? 0 })),
    [info],
  )
  return captureFields({
    columns,
    buses: info.buses,
    settings: { ...s, startSec: s.startSec ?? NaN, endSec: s.endSec ?? NaN },
    modes,
    sampling,
    windows,
    time_units,
    change,
    reset,
  })
}
function WaveFolder() {
  return (
    <svg className="wave-folder" viewBox="0 0 118 78" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="cover-ink" x1="0" y1="0" x2="1" y2=".8">
          <stop stopColor="#438aff" />
          <stop offset="1" stopColor="#254ddd" />
        </linearGradient>
      </defs>
      <g stroke="var(--trace-blue)" strokeWidth="2" strokeLinecap="round" opacity=".64">
        <path d="M4 39H12M8 35V43M100 11H108M104 7V15" />
        <circle cx="104" cy="57" r="2.5" />
        <circle cx="23" cy="9" r="1.5" />
      </g>
      <ellipse cx="59" cy="70" rx="38" ry="4.5" fill="var(--blue)" opacity=".1" />
      <path d="M24 27Q24 20 31 20H46L53 27H85Q92 27 92 34V59L27 60Z" fill="#86adfa" />
      <g transform="rotate(-9 57 32)">
        <rect x="35" y="9" width="48" height="49" rx="5" fill="#eff8ff" stroke="#becff9" />
        <path d="M43 18H73M43 24H63" stroke="#8bb0f6" strokeWidth="3" strokeLinecap="round" />
      </g>
      <path d="M26 38Q25 33 31 33H88Q94 33 93 39L90 62Q89 68 82 68H37Q30 68 29 62Z" fill="url(#cover-ink)" />
      <path d="M26 37Q26 33 31 33H88Q93 33 93 37" stroke="#99c7ff" strokeWidth="1.2" />
      <path
        d="M40 54H48V47H55V41H62V58H69V49H78"
        stroke="white"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="78" cy="49" r="3" fill="#68f5da" />
    </svg>
  )
}
// The browser owns URLs, Files and worker transport. The MoonBit dialog
// decides which revision may update the preview or accept a record.
function startReader(selection: Selection, current: Params, events: ReaderEvents): LocalReader {
  const url = workerURL()
  let worker: Worker
  try {
    worker = new Worker(url)
  } catch {
    URL.revokeObjectURL(url)
    events.fail(-1, '浏览器无法启动本地解析线程，请使用桌面版 Chrome 或 Edge 打开本文件。')
    const noop = () => {}
    return { close: noop, preview: noop, seek: noop, accept: noop }
  }
  worker.onerror = () => events.fail(-1, '解析线程异常，请检查文件或缩短导出的时间段。')
  worker.onmessage = ({ data: m }) => {
    switch (m.type) {
      case 'ready':
        events.ready(m.info)
        break
      case 'progress':
        events.progress(m.pct)
        break
      case 'view':
        events.preview(m.id, m.preview)
        break
      case 'error':
        events.fail(m.id ?? -1, m.text)
        break
      case 'result':
        events.result(m.id, m.source)
        break
    }
  }
  worker.postMessage({
    type: 'open',
    file: selection.file,
    format: selection.fmt,
    params: selection.example ? defaults : current,
  })
  return {
    close: () => {
      worker.terminate()
      URL.revokeObjectURL(url)
    },
    preview: (id, settings, start) => worker.postMessage({ type: 'preview', id, settings, start }),
    seek: (id, start) => worker.postMessage({ type: 'seek', id, start }),
    accept: (id) => worker.postMessage({ type: 'accept', id }),
  }
}

const formatList = formats.map(([value, label]) => ({ value, label }))
export function ImportDialog({ file, previous, add, close, current }: Props) {
  const capture = previous?.capture
  const format = capture?.requested ?? 'auto'
  const body = importDialog({
    initial: file
      ? {
          file,
          fmt: format,
          example: !!previous?.example,
          settings: capture ? { ...capture.settings, win: current.win } : undefined,
        }
      : undefined,
    format,
    formats: formatList,
    examples,
    sample: cadenceSample,
    folder: <WaveFolder />,
    title: formatTitle,
    close,
    start: (selection, events) => startReader(selection, current, events),
    add: (source, selection) => add({ ...source, localFile: selection.file, example: selection.example }),
    fields: (info, s, change, reset) => (
      <Fields key={info.name + info.format} {...{ info, s, change, reset }} />
    ),
    preview: (view, seek, locked) => <Preview {...{ view, seek, locked }} />,
  })
  return (
    <Modal title="导入数据" usage="import" close={close} wide icon={<FileSpreadsheet />}>
      {body}
    </Modal>
  )
}

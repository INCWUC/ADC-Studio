import { readWave, type Dataset, type Format } from './cadence'
import { describe, extract, type Extraction, type CaptureSettings, type FileInfo } from './capture'
import { type Params } from './dsp'
import { runJob, type Job } from './measure'

// The worker owns all raw channels. Only metadata and a small preview leave
// the worker until the user confirms the selected sampling plan.
type Request =
  | { type: 'job'; job: Job }
  | { type: 'open'; file: File; format: Format; params: Params }
  | { type: 'preview'; settings: CaptureSettings; id: number }
  | { type: 'accept'; id: number }
let data: Dataset, info: FileInfo, current: Params, requested: Format
let prepared: Extraction | undefined,
  revision = -1
const channel = self as unknown as { postMessage: (message: unknown, transfer?: Transferable[]) => void }
self.onmessage = async ({ data: message }: MessageEvent<Request>) => {
  try {
    if (message.type === 'job') {
      await runJob(message.job, (m) =>
        channel.postMessage(
          m,
          m.type === 'loaded'
            ? [m.source.samples.buffer, m.source.times!.buffer]
            : m.type === 'trace'
              ? [m.trace.spectrum.buffer]
              : [],
        ),
      )
    } else if (message.type === 'open') {
      requested = message.format
      current = message.params
      data = await readWave(message.file, requested, (pct) => channel.postMessage({ type: 'progress', pct }))
      info = describe(data, current)
      channel.postMessage({ type: 'ready', info })
    } else if (message.type === 'preview') {
      prepared = undefined
      revision = message.id
      prepared = extract(data, info, message.settings, current, requested)
      channel.postMessage({ type: 'view', id: message.id, preview: prepared.preview })
    } else {
      if (!prepared || revision !== message.id) throw Error('预览已变化，请核对参数后重试。')
      const source = prepared.source
      channel.postMessage({ type: 'result', id: revision, source }, [
        source.samples.buffer,
        source.times!.buffer,
      ])
      prepared = undefined
    }
  } catch (e) {
    channel.postMessage({
      type: 'error',
      id: 'id' in message ? message.id : undefined,
      text: (e as Error).message || '读取失败，请检查导出格式。',
    })
  }
}

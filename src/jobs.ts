import { useEffect, useRef, useState } from 'react'
import { type EventData, type Job } from './measure'
// The local bootstrap attaches the worker code to the running classic script.
const workerBlob = (document.currentScript as HTMLScriptElement & { workerSource: Blob }).workerSource
export function workerURL() {
  return URL.createObjectURL(workerBlob)
}
export function startJob(job: Job, receive: (m: EventData) => void, fail: (text: string) => void) {
  const url = workerURL()
  let worker: Worker
  try {
    worker = new Worker(url)
  } catch {
    URL.revokeObjectURL(url)
    fail('无法启动本地线程，请使用 Chrome 或 Edge 打开。')
    return () => {}
  }
  let active = true
  const stop = () => {
    if (!active) return
    active = false
    worker.terminate()
    URL.revokeObjectURL(url)
  }
  worker.onerror = () => {
    if (active) {
      stop()
      fail('后台计算异常，请检查文件或缩小数据范围。')
    }
  }
  worker.onmessage = ({ data: m }) => {
    if (!active) return
    if (['done', 'swept', 'loaded', 'trace', 'lanes', 'experiment', 'filtered', 'error'].includes(m.type))
      stop()
    if (m.type === 'error') fail(m.text)
    else receive(m)
  }
  if (job.type === 'fir') {
    // The analysis and its time-domain tools still own the original buffer.
    // Transfer only the chosen frame, even for a view into a much larger file.
    const x = job.input.x.slice()
    worker.postMessage({ type: 'job', job: { ...job, input: { ...job.input, x } } }, [x.buffer])
  } else worker.postMessage({ type: 'job', job })
  return stop
}
export function useJob() {
  const stop = useRef<() => void>(() => {})
  const [busy, wait] = useState(false),
    [error, warn] = useState('')
  const cancel = () => {
    stop.current()
    wait(false)
  }
  useEffect(() => () => stop.current(), [])
  const run = (job: Job, receive: (m: EventData) => void) => {
    stop.current()
    warn('')
    wait(true)
    stop.current = startJob(
      job,
      (m) => {
        if (!['progress', 'row', 'scan-row'].includes(m.type)) wait(false)
        receive(m)
      },
      (text) => {
        wait(false)
        warn(text)
      },
    )
  }
  return { busy, error, run, cancel, warn }
}

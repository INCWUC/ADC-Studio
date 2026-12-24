import { useEffect, useRef, useState } from 'react'
import { type EventData, type Job } from './measure'
declare const CAPTURE_SCRIPT: string
export function startJob(job: Job, receive: (m: EventData) => void, fail: (text: string) => void) {
  const url = URL.createObjectURL(new Blob([CAPTURE_SCRIPT], { type: 'text/javascript' }))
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
    if (['done', 'swept', 'loaded', 'trace', 'error'].includes(m.type)) stop()
    if (m.type === 'error') fail(m.text)
    else receive(m)
  }
  worker.postMessage({ type: 'job', job })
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
        if (!['progress', 'row'].includes(m.type)) wait(false)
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

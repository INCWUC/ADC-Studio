import { useEffect, useState, useRef } from 'react'
import { Activity, Download } from 'lucide-react'
import { hz, metric, num, type Analysis, type Params } from './dsp'
import { timeLabel } from './capture'
import { Panel, Stats, baseName, saveCSV } from './ui'

// Store only navigation metadata, never spectra or sample buffers. Revisiting
// the same applied settings restores the selected row after export or FIR.
export const reviews = new WeakMap<Params, { p: Params; index: number }>()
export const chosenFrame = new WeakMap<Params, number>()

export function saveFrames(a: Analysis) {
  saveCSV(baseName(a.source.name) + '_frames.csv', [
    [
      'Frame',
      'Start sample',
      'Last sample',
      'First time (s)',
      'Last time (s)',
      'DC (FS)',
      'Over range',
      'Fundamental (Hz)',
      'Level (dBFS)',
      'SNDR (dB)',
      'Status',
    ],
    ...a.segments.map((r) =>
      [
        r.index + 1,
        r.start,
        r.start + a.p.n - 1,
        r.time,
        r.endTime,
        r.dc,
        r.clip,
        r.freq,
        r.level,
        r.sndr,
        r.reason || (r.clip ? '超出满量程' : 'OK'),
      ].map((v) => (typeof v === 'number' && !Number.isFinite(v) ? null : v)),
    ),
  ])
}

export function FramePanel({
  a,
  disabled,
  inspect,
}: {
  a: Analysis
  disabled: boolean
  inspect: (i: number) => void
}) {
  const { segments, stability: s } = a
  const worst = s.worst == null ? undefined : segments[s.worst]
  const anomaly = segments.find((r) => r.reason || r.clip)
  const [choice, setChoice] = useState<{ p: Params; index: number }>()
  const select = (index: number) => {
    setChoice({ p: a.p, index })
    chosenFrame.set(a.p, index)
  }
  const selected = choice?.p === a.p ? choice.index : chosenFrame.get(a.p)
  const row = segments[selected ?? -1] ?? anomaly ?? worst ?? segments[0]
  const strip = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const list = strip.current
    const item = list?.children[row.index] as HTMLElement | undefined
    if (
      list &&
      item &&
      (item.offsetLeft < list.scrollLeft ||
        item.offsetLeft + item.offsetWidth > list.scrollLeft + list.clientWidth)
    )
      list.scrollLeft = item.offsetLeft - (list.clientWidth - item.offsetWidth) / 2
  }, [row])
  const levels = segments.map((r) => r.sndr).filter(Number.isFinite)
  const min = Math.min(0, ...levels),
    max = Math.max(1, ...levels)
  const text = (v: number, u: string) => (Number.isFinite(v) ? metric(v) + ' ' + u : '—')
  return (
    <Panel
      title="分段检查"
      cls="frames"
      icon={<Activity />}
      action={
        <button className="plain" onClick={() => saveFrames(a)}>
          <Download />
          导出分段 CSV
        </button>
      }
    >
      <Stats
        items={[
          ['有效段', levels.length + ' / ' + segments.length],
          ['最低 SNDR', text(worst?.sndr ?? NaN, 'dB')],
          ['SNDR 极差', text(s.sndr, 'dB')],
          ['基波电平极差', text(s.level, 'dB')],
        ]}
      />
      {s.warnings.length > 0 && (
        <p className="hint warning">{s.warnings.join('，')}。请核对各段是否适合一起平均。</p>
      )}
      <div className="frame-actions">
        <strong>逐段 SNDR · dB</strong>
        {anomaly && (
          <button className="plain" onClick={() => select(anomaly.index)}>
            首个异常段
          </button>
        )}
        {worst && (
          <button className="plain" onClick={() => select(worst.index)}>
            定位最低段
          </button>
        )}
      </div>
      <div className="frame-strip" ref={strip}>
        {segments.map((r) => (
          <button
            key={r.index}
            aria-label={'选择第 ' + (r.index + 1) + ' 段'}
            aria-pressed={row === r}
            title={
              r.reason ||
              '第 ' + (r.index + 1) + ' 段 · ' + text(r.sndr, 'dB') + (r.clip ? ' · 超出满量程' : '')
            }
            className={r.reason || r.clip ? 'bad' : r === worst ? 'lowest' : ''}
            onClick={() => select(r.index)}
          >
            <span>{metric(r.sndr)}</span>
            <i style={{ height: (r.reason ? 3 : Math.max(3, (40 * (r.sndr - min)) / (max - min))) + 'px' }} />
            <span>#{r.index + 1}</span>
          </button>
        ))}
      </div>
      <div className="frame-read">
        <div aria-live="polite">
          <strong>
            第 {row.index + 1} 段 · 样本 {num(row.start)} – {num(row.start + a.p.n - 1)}
          </strong>
          <div className="frame-details">
            <span>
              时间 {timeLabel(row.time, 6)} – {timeLabel(row.endTime, 6)}
            </span>
            <span>
              {row.reason || '基波 ' + hz(row.freq, 5) + ' · ' + text(row.level, 'dBFS')}
              {row.clip > 0 && ' · ' + row.clip + ' 点超出满量程'}
            </span>
          </div>
        </div>
        <button className="button sm" disabled={disabled} onClick={() => inspect(row.index)}>
          查看该段频谱
        </button>
      </div>
      {disabled && <p className="small-note">请先应用已修改的分析设置。</p>}
    </Panel>
  )
}

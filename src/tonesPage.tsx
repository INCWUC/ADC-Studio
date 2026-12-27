import { useMemo, useState } from 'react'
import { AlertTriangle, ArrowRight, AudioLines, Download, Info, SlidersHorizontal } from 'lucide-react'
import { type Analysis, type Source, dbp, hz, metric, num, short } from './dsp'
import { measureTones, toneDefault, twoTone, type TonePlan, type ToneResult } from './tones'
import {
  Field,
  Seg,
  Select,
  Panel,
  Toggle,
  NumberBox,
  Stats,
  baseName,
  saveCSV,
  useToolState,
  type Notify,
} from './ui'
import { Spectrum } from './spectrum'

function exportTable(a: Analysis, r: ToneResult) {
  const ok = (v: number) => (Number.isFinite(v) ? v : '')
  saveCSV(baseName(a.source.name) + '_tones.csv', [
    [
      'line',
      'type',
      'frequency_Hz',
      'bin',
      'level_dBFS',
      'relative_to_strongest_dBc',
      'status',
      'raw_band_dBFS',
      'above_local_background_dB',
    ],
    ...r.products.map((v) => [
      v.label,
      v.kind,
      v.frequency,
      v.bin,
      ok(v.db),
      ok(v.dbc),
      v.status,
      v.power > 1e-28 ? dbp(v.power) : '',
      ok(v.margin ?? NaN),
    ]),
    [],
    ['metric', 'value', 'unit'],
    ['SNDR', ok(r.sndr), 'dB'],
    ['SFDR', ok(r.sfdr), 'dBc'],
    ['IMD2', ok(r.imd2), 'dBc'],
    ['IMD3', ok(r.imd3), 'dBc'],
    ['sum_carriers', dbp(r.total), 'dBFS'],
    ['largest_spur', r.spurBin ? a.df * r.spurBin : '', 'Hz'],
    ['band_start', r.lo * a.df, 'Hz'],
    ['band_end', r.hi * a.df, 'Hz'],
    ['radius', r.w, 'bin'],
    ['FFT_length', a.p.n, ''],
    ['sample_rate', a.p.fs, 'Hz'],
    ['window', a.p.win, ''],
    ['frames', a.frames, ''],
  ])
}
const counts = Array.from(
  { length: 8 },
  (_, i) => [i + 1, i === 0 ? '单音 · 带通' : i === 1 ? '双音 · IMD' : i + 1 + ' 音'] as const,
)
const groups = [
  ['key', '载波与互调'],
  ['all', '全部谱线'],
  ['issue', '未分离'],
] as [string, string][]
export function TonesPage({
  a,
  add,
  notify,
}: {
  a: Analysis
  add: (s: Source, dest: string) => void
  notify: Notify
}) {
  const [p, update] = useToolState('tone-plan', toneDefault)
  const [group, view] = useState('key')
  const [band, zoom] = useState(false)
  const [focus, locate] = useState<{ bin: number; title: string }>()
  const [unit, units] = useState('Hz')
  const patch = (next: Partial<TonePlan>) => {
    update({ ...p, ...next })
    locate(undefined)
  }
  const attempt = useMemo(() => {
    try {
      return { data: measureTones(a, p) }
    } catch (e) {
      return { error: (e as Error).message }
    }
  }, [a, p])
  const r = attempt.data
  const freqs = Array.from(
    { length: p.count },
    (_, i) => r?.freq[i] ?? p.frequencies[i] ?? (i ? 0 : a.tones[0].freq),
  )
  const list = r?.products.filter(
    (v) =>
      group === 'all' ||
      (group === 'key' ? ['F', 'IM3', 'IM2'].includes(v.kind) : !!v.status && v.status !== '带外'),
  )
  const table = r && list
  const example = () => {
    update(toneDefault)
    view('key')
    zoom(false)
    locate(undefined)
    add(twoTone(), 'tones')
  }
  const nyq = a.p.fs / 2
  const input = (label: string, value: number, change: (v: number) => void) => (
    <Field key={label} label={label}>
      <NumberBox label={label} value={+value.toPrecision(12)} min={0} max={nyq} unit="Hz" change={change} />
    </Field>
  )
  return (
    <div className="lab sar-lab">
      <div className="card lab-bar">
        <div className="lab-source">
          <span className="lab-icon">
            <AudioLines />
          </span>
          <div>
            <strong>
              {hz(a.p.fs)} · {num(a.p.n)} 点 · {a.p.win}
            </strong>
            <small>
              分辨率 {hz(a.df, 5)} · {a.frames} 段平均 · 已排除直流及 {a.dcBins} 个低频点
            </small>
          </div>
        </div>
        <div className="lab-actions">
          <button className="button sm" onClick={example}>
            载入双音示例
          </button>
          <button className="button sm primary" disabled={!r} onClick={() => r && exportTable(a, r)}>
            <Download />
            多音结果
          </button>
        </div>
      </div>
      <div className="tool-layout">
        <div className="tool-main">
          {r ? (
            <Stats
              items={[
                ['合计 SNDR', metric(r.sndr), 'dB'],
                ['SFDR', metric(r.sfdr), 'dBc'],
                ...(p.count === 1
                  ? ([
                      ['载波电平', metric(r.reference), 'dBFS'],
                      ['最大杂散', r.spurBin ? hz(r.spurBin * a.df) : '—'],
                    ] as [string, string, string?][])
                  : ([
                      ['近端 IMD3', metric(r.imd3), 'dBc'],
                      ['合计 IMD2', metric(r.imd2), 'dBc'],
                    ] as [string, string, string?][])),
              ]}
            />
          ) : (
            <div className="hint warning" role="alert">
              <AlertTriangle />
              {attempt.error}
            </div>
          )}
          {r?.weak && (
            <div className="hint warning">
              <AlertTriangle />
              至少一个候选载波接近平均背景电平。请核对激励和频率，当前结果仅供排查。
            </div>
          )}
          <Spectrum
            id="multi"
            a={a}
            multi={r}
            band={!!r && band}
            focus={focus}
            markers={false}
            floor={false}
            notify={notify}
          />
          {r && table && (
            <>
              <div className="card studio-actions">
                <Toggle name="仅看积分区间" checked={band} change={zoom} />
                <span>
                  {hz(a.df * r.lo)} – {hz(a.df * r.hi)} · ±{r.w} Bin
                </span>
                <span>总载波 {metric(dbp(r.total))} dBFS</span>
              </div>
              <Panel
                title="测量明细"
                cls="lab-table tone-list"
                action={<Seg small active={group} set={view} items={groups} />}
              >
                <div className="scroll-table readings pairs">
                  <table>
                    <thead>
                      <tr>
                        {['分量', '折叠频率', '频点', 'dBFS', 'dBc', '状态'].map((x) => (
                          <th key={x}>{x}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {table.map((v) => (
                        <tr key={v.label}>
                          <td>{v.label}</td>
                          <td data-label="折叠频率">{hz(v.frequency, 6)}</td>
                          <td data-label="频点">
                            <button
                              className="plain"
                              onClick={() => {
                                if (v.bin < r.lo || v.bin > r.hi) zoom(false)
                                locate({ bin: v.bin, title: v.label })
                              }}
                            >
                              {v.bin}
                            </button>
                          </td>
                          <td data-label="幅度 dBFS">{metric(v.db, 3)}</td>
                          <td data-label="相对 dBc">{metric(v.dbc, 3)}</td>
                          <td data-end="" className={v.status && v.status !== '带外' ? 'sar-bad' : ''}>
                            {v.status ||
                              (Number.isFinite(v.db) ? (v.kind === 'F' ? '载波' : '已积分') : '无能量')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!table.length && <p className="lab-note">没有符合筛选的谱线。</p>}
                </div>
                <p className="lab-note">
                  点击频点定位谱线。每行 dBc
                  相对最强载波。产物按折叠位置积分，可能包含同频杂散。重叠或越界时无法单独计量。
                </p>
                {table.some((v) => v.status === '接近背景' || v.status === '邻域不足') && (
                  <p className="lab-note">
                    产物功率比相同宽度的邻域背景高不到 6 dB，或背景不足 12 个频点时，暂不计入
                    IMD。这是经验筛选，CSV 保留原始积分值与背景差。
                  </p>
                )}
              </Panel>
              <div className="hint">
                <Info />
                <span>
                  SNDR 使用载波功率之和除以剩余带内功率。SFDR 以最强载波为基准。IMD2 合并两两和频与差频，IMD3
                  合并两两 2Fᵢ − Fⱼ，均相对全部载波功率。对应分量不全时显示横线。
                </span>
              </div>
            </>
          )}
        </div>
        <div className="tool-controls">
          <Panel
            cls="lab-controls"
            title="载波设置"
            icon={<SlidersHorizontal />}
            reset={() => {
              update(toneDefault)
              locate(undefined)
              zoom(false)
              view('key')
            }}
          >
            <Field label="载波数量">
              <Select label="载波数量" items={counts} value={p.count} change={(count) => patch({ count })} />
            </Field>
            <Seg
              active={p.auto ? 'auto' : 'manual'}
              items={[
                ['auto', '自动识别'],
                ['manual', '手动指定'],
              ]}
              set={(v) => patch({ auto: v === 'auto', frequencies: p.auto ? freqs : p.frequencies })}
            />
            {p.auto ? (
              <>
                {r && (
                  <div className="ns-target">
                    {r.freq.map((f, i) => (
                      <span key={i}>
                        F{i + 1} <b>{hz(f, 6)}</b>
                      </span>
                    ))}
                  </div>
                )}
                <p className="lab-note">
                  在积分区间查找相距足够远、峰值距最强峰 30 dB
                  以内的候选。请确认其对应真实激励，强谐波也可能入选。
                </p>
              </>
            ) : (
              <>
                <Seg
                  small
                  active={unit}
                  items={[
                    ['Hz', '按频率'],
                    ['Bin', '按频点'],
                  ]}
                  set={units}
                />
                {freqs.map((v, i) => {
                  const label = '载波 F' + (i + 1)
                  const set = (x: number) => patch({ frequencies: freqs.map((f, k) => (k === i ? x : f)) })
                  return unit === 'Hz' ? (
                    input(label, v, set)
                  ) : (
                    <Field key={label + '-bin'} label={label}>
                      <NumberBox
                        label={label}
                        min={0}
                        max={a.half}
                        unit="Bin"
                        value={+short(v / a.df, 7)}
                        change={(v) => set(Math.min(nyq, v * a.df))}
                      />
                    </Field>
                  )
                })}
                <p className="lab-note">按频率由低到高填写。可用小数频点标记非相干载波。</p>
              </>
            )}
            <Field label="积分范围">
              <Select
                label="积分范围"
                value={p.band}
                items={[
                  ['nyquist', '全奈奎斯特区间'],
                  ['fft', '沿用 FFT 带宽'],
                  ['custom', '自定义带通'],
                ]}
                change={(band) => patch({ band, high: p.high || nyq })}
              />
            </Field>
            {p.band === 'custom' && (
              <>
                {input('下限频率', p.low, (low) => patch({ low }))}
                {input('上限频率', p.high, (high) => patch({ high }))}
              </>
            )}
            <Toggle
              name="沿用谱线积分半宽"
              checked={p.radius === -1}
              change={(on) => patch({ radius: on ? -1 : a.radius })}
            />
            {p.radius !== -1 && (
              <Field label="积分半宽">
                <NumberBox
                  label="积分半宽"
                  value={p.radius}
                  change={(radius) => patch({ radius })}
                  min={0}
                  max={64}
                  step={1}
                  unit="Bin"
                />
              </Field>
            )}
            <a className="plain" href="#fft">
              设置窗、点数与分段平均 <ArrowRight />
            </a>
          </Panel>
        </div>
      </div>
    </div>
  )
}

import { useState, useEffect, useMemo } from 'react'
import {
  Activity,
  Crosshair,
  FileSpreadsheet,
  RefreshCw,
  Info,
  AlertTriangle,
  AudioLines,
  ChartNoAxesColumn,
  ChevronDown,
  CircleCheck,
  CircleHelp,
  Download,
  Gauge,
  Play,
  Radio,
  RadioTower,
  Timer,
  Filter,
  Files,
  DraftingCompass,
  Layers,
  Signal,
  SlidersHorizontal,
  Waves,
} from 'lucide-react'
import {
  type Analysis,
  type Params,
  type Source,
  analyze,
  valid,
  metric,
  metricInfo,
  hz,
  num,
  short,
  winTypes,
  windowNames,
  widthFor,
  sampleTime,
  capturedRate,
  resolvedTone,
  toneStatus,
  searchNames,
  type SearchMode,
} from './dsp'
import { FramePanel, reviews, chosenFrame } from './frames'
import { BenchmarkShortcut } from './benchmarkView'
import { Spectrum } from './spectrum'
import { basicIssues, issues, diagnose } from './diagnostics'
import { timeLabel, samplingNames, modeNames } from './capture'
import { formatTitle } from './cadence'
import { Field, NumberBox, Panel, Select, Tip, Toggle, baseName, saveCSV, type Notify } from './ui'
const metricIcons = [Gauge, AudioLines, Signal, RadioTower, Waves]
export function Metrics({ a }: { a: Analysis }) {
  return (
    <div className="metrics">
      {metricInfo.map(([id, label, unit, help], i) => {
        const Icon = metricIcons[i]
        return (
          <section className={'card metric m-' + id} key={id}>
            <div>
              <span className="micon">
                <Icon />
              </span>
              <span>{label}</span>
              <span className="metric-name">{help.split('，')[0]}</span>
              <Tip text={help} />
            </div>
            {i === 0 && (
              <svg className="metric-emblem" viewBox="0 0 117 100" fill="none" aria-hidden="true">
                <path d="M2 104C35 104 46 29 87 29S136 100 156 100" stroke="currentColor" strokeWidth="1.6" />
                <path
                  d="M15 103h14V89h13V74h13V59h13V44h13V29h13v15h13v15h13v15"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
              </svg>
            )}
            <strong data-metric={id}>
              {metric(a[id])}
              <small>{unit}</small>
            </strong>
          </section>
        )
      })}
    </div>
  )
}

export { issues } from './diagnostics'
export function toneRows(a: Analysis) {
  return [
    ['Order', 'Frequency_Hz', 'Bin', 'dBFS', 'dBc', 'Status'],
    ...a.tones.map((t) => [
      t.order,
      t.empty ? '' : t.freq,
      t.empty ? '' : t.bin,
      !resolvedTone(t) ? '' : t.db,
      !resolvedTone(t) || !resolvedTone(a.tones[0]) ? '' : t.dbc,
      t.empty
        ? 'No signal'
        : t.overlap
          ? 'Overlap'
          : t.edge
            ? 'Band edge'
            : t.inside
              ? 'Included'
              : 'Out of band',
    ]),
  ]
}
export function captureFields(a: Analysis): [string, string][] {
  const c = a.source.capture
  if (!c) return []
  const s = c.settings
  const fmt = a.source.bits
    ? a.source.bits + ' bit · ' + (s.mode === 'signed' ? '有符号整数' : s.twos ? '二进制补码' : '偏移二进制')
    : '满量程峰值 ' + s.normalizedBy + ' · 中点 ' + s.offset
  const rows: [string, string][] = [
    [s.mode === 'bits' ? '信号顺序 MSB → LSB' : '原始信号', c.channels.join(' · ')],
    ['时间轴', c.axis + ' · 原始 ' + num(c.rawCount) + ' 点'],
    ['取样设置', c.method + (s.skip ? ' · 跳过 ' + num(s.skip) + ' 点' : '')],
    [
      '输出格式',
      modeNames[s.mode] + ' · ' + fmt + (s.mode === 'bits' ? ' · 判决阈值 ' + s.logic + ' V' : ''),
    ],
    ['取样频率', hz(capturedRate(a.source), 7) + ' · ' + num(c.count) + ' 点'],
    ['已取样范围', timeLabel(c.start, 9) + ' 至 ' + timeLabel(c.end, 9)],
    [
      '当前 FFT 区间',
      timeLabel(sampleTime(a.source, a.p.start, a.p.fs), 9) +
        ' 至 ' +
        timeLabel(sampleTime(a.source, a.p.start + a.x.length - 1, a.p.fs), 9),
    ],
  ]
  return rows
}
function CaptureStrip({ a, reimport }: { a: Analysis; reimport: () => void }) {
  const c = a.source.capture!
  const [open, expand] = useState(false)
  return (
    <div className="capture-strip card">
      <div>
        <button aria-expanded={open} className="strip-title" onClick={() => expand(!open)}>
          <FileSpreadsheet />
          <strong>{formatTitle(c.format)}</strong>
          <span>{c.signal}</span>
          <i />
          <span>{samplingNames[c.settings.sampling]}</span>
          <ChevronDown />
        </button>
        <button
          className="plain"
          onClick={reimport}
          title={
            a.source.localFile
              ? undefined
              : '当前工程只保留取样结果。可重新导入原始波形，或在工程中使用「替换波形」。'
          }
        >
          <RefreshCw />
          {a.source.localFile ? '重新取样' : '导入原始波形'}
        </button>
      </div>
      {open && (
        <div className="capture-rows">
          {captureFields(a).map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{value}</b>
            </div>
          ))}
          {c.warnings.map((t) => (
            <p key={t} className="capture-note">
              <Info />
              {t}
            </p>
          ))}
        </div>
      )}
    </div>
  )
}
function NoiseStats({ a }: { a: Analysis }) {
  return (
    <div className="noise-stats">
      {[
        ['带内积分噪声', metric(a.noiseDb) + ' dBFS'],
        ['噪声有效值', Number.isFinite(a.noiseDb) ? short(a.integratedRms * 1e6, 4) + ' µFS' : '—'],
        ['平均噪声谱密度', metric(a.density) + ' dBFS/Hz'],
        ['等效噪声带宽', hz(a.enbw * a.df, 5)],
        ['分段功率平均', num(a.frames) + ' × ' + num(a.p.n) + ' 点'],
        ['有效积分频段', hz((a.dcBins + 1) * a.df, 4) + ' – ' + hz(a.last * a.df, 4)],
        ['基波电平', metric(a.tones[0].db) + ' dBFS'],
        ['最大杂散', a.spurBin ? hz(a.spurBin * a.df, 5) : '—'],
        ['噪声谱斜率', Number.isFinite(a.slope) ? metric(a.slope, 1) + ' dB/dec' : '—'],
        ['谱线积分半宽', '± ' + a.radius + ' bins'],
      ].map(([l, v]) => (
        <div key={l}>
          <span>{l}</span>
          <strong>{a.reason ? '—' : v}</strong>
        </div>
      ))}
      <p>
        带内积分噪声剔除直流保护区、基波和已识别的谐波。PSD
        以满量程正弦功率为参考，使用实际频点宽度与窗能量校正。
      </p>
    </div>
  )
}
export function spurRows(a: Analysis) {
  return [
    ['Rank', 'Frequency_Hz', 'Bin', 'dBFS', 'dBc', 'Harmonic'],
    ...a.spurs.map((t, i) => [i + 1, t.freq, t.bin, t.db, t.dbc, t.order ? 'H' + t.order : '']),
  ]
}
function SpurList({ a, focus }: { a: Analysis; focus: (bin: number, title: string) => void }) {
  if (!a.spurs.length)
    return (
      <p className="capture-note" style={{ padding: 20 }}>
        当前无法分辨有效杂散，请查看智能诊断。
      </p>
    )
  return (
    <div className="scroll-table readings bin-list">
      <table>
        <thead>
          <tr>
            <th>排序</th>
            <th>频率</th>
            <th>幅度 (dBFS)</th>
            <th>相对基波 (dBc)</th>
            <th>定位</th>
          </tr>
        </thead>
        <tbody>
          {a.spurs.map((t, i) => (
            <tr key={t.bin}>
              <td>
                <span className="harm-tag">#{i + 1}</span>
                {t.order ? 'H' + t.order : '杂散'}
              </td>
              <td data-label="频率">{hz(t.freq, 5)}</td>
              <td data-label="幅度 dBFS">{metric(t.db)}</td>
              <td data-label="相对 dBc">{metric(t.dbc)}</td>
              <td data-end="">
                <button
                  className="plain jump-bin"
                  aria-label={'定位杂散 ' + (i + 1)}
                  onClick={() => focus(t.bin, '#' + (i + 1))}
                >
                  <Crosshair /> {t.bin}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
function Details({ a, focus }: { a: Analysis; focus: (bin: number, title: string) => void }) {
  const warn = issues(a)
  const findings = diagnose(a)
  const [active, choose] = useState('tones')
  return (
    <section
      className="card details"
      data-manual-view={active === 'diag' ? 'diag' : a.frames > 1 ? 'frames' : undefined}
    >
      <div className="detail-head">
        <div className="detail-tabs">
          <button className={active === 'tones' ? 'active' : ''} onClick={() => choose('tones')}>
            谐波详情
          </button>
          <button className={active === 'spurs' ? 'active' : ''} onClick={() => choose('spurs')}>
            杂散排行
          </button>
          <button className={active === 'noise' ? 'active' : ''} onClick={() => choose('noise')}>
            噪声分析
          </button>
          <button
            aria-label="智能诊断"
            className={active === 'diag' ? 'active' : ''}
            onClick={() => choose('diag')}
          >
            智能诊断{warn.length > 0 && <b>{warn.length}</b>}
          </button>
        </div>
        {(active === 'tones' || active === 'spurs') && (
          <button
            className="plain"
            onClick={() =>
              active === 'tones'
                ? saveCSV(baseName(a.source.name) + '_harmonics.csv', toneRows(a))
                : saveCSV(baseName(a.source.name) + '_spurs.csv', spurRows(a))
            }
          >
            <Download />
            导出 CSV
          </button>
        )}
      </div>
      {active === 'spurs' ? (
        <SpurList a={a} focus={focus} />
      ) : active === 'noise' ? (
        <NoiseStats a={a} />
      ) : active === 'tones' ? (
        <div className="scroll-table readings bin-list">
          <table>
            <thead>
              <tr>
                <th>分量</th>
                <th>频率</th>
                <th>幅度 (dBFS)</th>
                <th>相对基波 (dBc)</th>
                <th>FFT Bin</th>
              </tr>
            </thead>
            <tbody>
              {a.tones.map((t) => (
                <tr key={t.order}>
                  <td>
                    <span className={'harm-tag ' + (t.order === 1 ? 'fund' : '')}>
                      {t.order === 1 ? 'F1' : 'H' + t.order}
                    </span>
                    {t.order === 1 ? '基波' : t.order + ' 次谐波'}
                    {toneStatus(t) !== '带内' ? ' · ' + toneStatus(t) : ''}
                  </td>
                  <td data-label="频率">{t.empty ? '—' : hz(t.freq, 5)}</td>
                  <td data-label="幅度 dBFS">{!resolvedTone(t) ? '—' : metric(t.db)}</td>
                  <td data-label="相对 dBc">
                    {!resolvedTone(t) || !resolvedTone(a.tones[0]) ? '—' : metric(t.dbc)}
                  </td>
                  <td data-end="">
                    {t.empty ? (
                      '—'
                    ) : (
                      <button
                        className="plain jump-bin"
                        aria-label={'定位' + (t.order === 1 ? '基波' : '谐波 ' + t.order)}
                        onClick={() => focus(t.bin, t.order === 1 ? 'F1' : 'H' + t.order)}
                      >
                        <Crosshair />
                        {t.bin}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="diagnostics">
          <div className="diag-head">
            <strong>FFT 智能诊断</strong>
            <button
              className="plain"
              onClick={() =>
                saveCSV(baseName(a.source.name) + '_diagnosis.csv', [
                  ['级别', '项目', '依据', '建议', 'Bin'],
                  ...basicIssues(a).map((t) => ['注意', 'FFT 检查', t, '', '']),
                  ...findings.map((d) => [
                    d.level === 'info' ? '参考' : '注意',
                    d.title,
                    d.evidence,
                    d.action,
                    d.bin ?? '',
                  ]),
                ])
              }
            >
              <Download />
              导出诊断
            </button>
          </div>
          {basicIssues(a).map((t) => (
            <p className="warn-line" key={t}>
              <AlertTriangle />
              {t}
            </p>
          ))}
          {findings.map((d, i) => (
            <div key={i} className={'finding ' + d.level}>
              {d.level === 'info' ? <Info /> : <AlertTriangle />}
              <div>
                <strong>{d.title}</strong>
                <div>{d.evidence}</div>
                <small>{d.action}</small>
              </div>
              {d.bin !== undefined && (
                <button className="plain" onClick={() => focus(d.bin!, d.title)}>
                  <Crosshair /> Bin {d.bin}
                </button>
              )}
            </div>
          ))}
          {!warn.length && (
            <p>
              <CircleCheck />
              未检测到超量程、谐波重叠或基波越界。
            </p>
          )}
          <p>
            <Activity />
            积分频点 {a.dcBins + 1} – {a.last}，共 {num(a.x.length)} 个样本，{a.frames} 段线性功率平均，使用{' '}
            {windowNames[a.p.win]} 窗。
          </p>
          <p>
            <Radio />
            等效噪声带宽 {metric(a.enbw, 3)} bins。平均带内噪声电平 {metric(a.floor)} dBFS / bin。
            {a.spurBin ? '最大杂散位于 ' + hz(a.spurBin * a.df) + '。' : '没有可分辨的带内杂散。'}
          </p>
          {!a.reason && Number.isFinite(a.slope) && (
            <p>
              <ChartNoAxesColumn />
              噪声谱斜率约 {metric(a.slope, 1)} dB/dec，在 {hz(a.slopeLo)} 至 {hz(a.slopeHi)}{' '}
              排除已识别谱线后，按对数频段的中位电平拟合。斜率不能单独用于判定噪声整形阶数。
            </p>
          )}
          <p>
            <CircleHelp />
            基波按「{searchNames[a.search]}」识别。相邻杂散、低信噪比、非相干输入和多音信号均可能造成误差。
          </p>
        </div>
      )}
    </section>
  )
}

type Props = {
  a: Analysis
  setParams: (p: Params) => void
  draft?: Params
  edit: (p: Params) => void
  reimport: () => void
  sources: Source[]
  notify: Notify
  onCompare: (s: Source | undefined) => void
  compare?: Source
}
export function Analyzer({
  a,
  setParams,
  draft,
  edit,
  sources,
  notify,
  onCompare,
  compare,
  reimport,
}: Props) {
  const [focus, locate] = useState<{ bin: number; title: string }>(),
    [depth, setDepth] = useState(160)
  const p = draft ?? a.p
  const [exactN, useExact] = useState(false)
  const [customBW, custom] = useState(![1, 2, 4, 8, 16, 32, 64, 128, 256, 512].includes(p.osr))
  const [marks, toggle] = useState(true),
    [floor, showFloor] = useState(false)
  const [band, zoomBand] = useState(false),
    [expand, more] = useState(false)
  const src = a.source
  const back = reviews.get(a.p)
  const atOriginal = back && a.p.start === back.p.start + back.index * back.p.n && a.p.n === back.p.n
  const inspect = (index: number) => {
    const avg = back?.p ?? a.p
    const one = { ...avg, frames: 1, start: avg.start + index * avg.n }
    reviews.set(one, { p: avg, index })
    chosenFrame.set(avg, index)
    setParams(one)
    window.scrollTo(0, 0)
  }
  const available = Math.min(8, Math.floor((src.samples.length - a.p.start) / a.p.n))
  const apply = (params: Params) => {
    if (back && (params.frames ?? 1) === 1) reviews.set(params, back)
    setParams(params)
  }
  useEffect(() => {
    if (![1, 2, 4, 8, 16, 32, 64, 128, 256, 512].includes(a.p.osr)) custom(true)
    locate(undefined)
    zoomBand(false)
  }, [a])
  const setParam = (v: Partial<Params>) => edit({ ...p, ...v })
  const dirty = !!draft
  const msg = valid(src, p)
  const other = useMemo(
    () =>
      compare && !valid(compare, a.p) && Math.abs(a.p.fs - capturedRate(compare)) <= 1e-8 * a.p.fs
        ? analyze(compare, a.p)
        : undefined,
    [compare, a.p],
  )
  const warn = issues(a)
  return (
    <>
      {src.capture && <CaptureStrip a={a} reimport={reimport} />}
      {back && (
        <div className="hint frame-return" data-manual-view="frames">
          <span>
            {atOriginal
              ? '正在查看第 ' + (back.index + 1) + ' 段频谱 · 共 ' + back.p.frames + ' 段'
              : '已调整单段设置'}
            {dirty ? ' · 请先应用设置' : ''}
          </span>
          <div className="frame-nav">
            <button
              className="plain"
              disabled={dirty || back.index === 0}
              onClick={() => inspect(back.index - 1)}
            >
              上一段
            </button>
            <button
              className="plain"
              disabled={dirty || back.index + 1 >= back.p.frames!}
              onClick={() => inspect(back.index + 1)}
            >
              下一段
            </button>
            <button className="button sm" disabled={dirty} onClick={() => setParams(back.p)}>
              返回分段平均
            </button>
          </div>
        </div>
      )}
      <Metrics a={a} />
      <div className="monitor">
        <div className="monitor-main">
          <Spectrum
            a={a}
            focus={focus}
            depth={depth}
            markers={marks}
            floor={floor}
            band={band}
            compare={other}
            notify={notify}
          />
          <div className="lab-links">
            {available > 1 && a.frames === 1 && !back && (
              <button
                className="plain check-frames"
                disabled={dirty}
                title={dirty ? '请先应用已修改的设置' : '从当前起点分段平均。可在高级设置修改段数'}
                onClick={() => setParams({ ...a.p, frames: available })}
              >
                <Layers />
                检查 {available} 段
              </button>
            )}
            {a.frames > 1 && (
              <button
                className="plain check-frames"
                disabled={dirty}
                onClick={() => setParams({ ...a.p, frames: 1 })}
              >
                <Layers />
                退出分段平均
              </button>
            )}
            <a href="#tones">
              <AudioLines />
              多音与互调
            </a>
            <a href="#decimate">
              <Filter />
              数字抽取
            </a>
            <a href="#delay">
              <Timer />
              采样延时扫描
            </a>
            <a href="#pvt">
              <Files />
              PVT 批量分析
            </a>
            <a href="#paper">
              <DraftingCompass />
              论文绘图
            </a>
            <BenchmarkShortcut a={a} dirty={dirty} />
          </div>
          {a.reason && (
            <div className="hint warning">
              <AlertTriangle />
              {warn[0]}
            </div>
          )}
          {!dirty &&
            !a.reason &&
            (a.leakage || a.offsetBins > 0.06) &&
            a.p.win !== 'BH7' &&
            a.peak > 7 + a.dcBins &&
            a.peak + 7 <= a.last && (
              <div className="hint leakage-action">
                <Info />
                <span>主峰可能存在频谱泄漏，建议核对相干采样，或使用七项窗。</span>
                <button
                  onClick={() => {
                    apply({ ...a.p, win: 'BH7', radius: undefined })
                    notify('已切换至七项 Blackman-Harris 并重新计算')
                  }}
                >
                  应用七项窗
                </button>
              </div>
            )}
          {a.frames > 1 && <FramePanel a={a} disabled={dirty} inspect={inspect} />}
          <Details
            a={a}
            focus={(bin, title) => {
              if (bin > a.last) zoomBand(false)
              locate({ bin, title })
            }}
          />
        </div>
        <div className="monitor-side">
          <Panel
            cls={'params' + (expand ? ' advanced-open' : '')}
            title={dirty ? '分析设置 · 未应用' : '分析设置'}
            icon={<SlidersHorizontal />}
            reset={() => {
              edit(src.params)
              setDepth(160)
              custom(![1, 2, 4, 8, 16, 32, 64, 128, 256, 512].includes(src.params.osr))
              useExact(false)
              toggle(true)
              showFloor(false)
              zoomBand(false)
              onCompare(undefined)
              notify('已恢复数据源的默认设置')
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                if (!msg) {
                  apply({ ...p })
                  notify(
                    '已完成 ' +
                      num(p.n) +
                      ' 点 FFT 分析' +
                      ((p.frames ?? 1) > 1 ? ' · ' + p.frames + ' 段平均' : ''),
                  )
                }
              }}
            >
              <Field
                label="采样频率"
                tip="每秒采样次数。修改采样率会改变 FFT 频率刻度，保留导入时间戳。如需重采样，请点击「重新取样」。"
              >
                <NumberBox
                  label="采样频率"
                  value={+(p.fs / 1e6).toPrecision(12)}
                  min={1e-9}
                  max={1e8}
                  unit="MHz"
                  change={(v) => setParam({ fs: v * 1e6 })}
                />
              </Field>
              <Field label="FFT 点数">
                {exactN ? (
                  <div className="custom-n">
                    <NumberBox
                      label="自定义 FFT 点数"
                      value={p.n}
                      min={64}
                      max={Math.min(1048576, src.samples.length)}
                      step={1}
                      change={(n) => setParam({ n })}
                    />
                    <button type="button" aria-label="切换点数列表" onClick={() => useExact(false)}>
                      <ChevronDown />
                    </button>
                  </div>
                ) : (
                  <Select
                    label="FFT 点数"
                    items={[
                      ...Array.from(
                        new Set([
                          ...Array.from(
                            { length: Math.min(20, Math.floor(Math.log2(src.samples.length))) - 5 },
                            (_, i) => 2 ** (i + 6),
                          ),
                          p.n,
                          ...(src.samples.length <= 1048576 ? [src.samples.length] : []),
                        ]),
                      )
                        .sort((x, y) => x - y)
                        .map(
                          (n) =>
                            [n, num(n) + (n === src.samples.length && !!(n & (n - 1)) ? ' · 全部' : '')] as [
                              number,
                              string,
                            ],
                        ),
                      [-1, '自定义点数…'],
                    ]}
                    value={p.n}
                    change={(n) => (n === -1 ? useExact(true) : setParam({ n }))}
                  />
                )}
              </Field>
              <Field label="窗函数">
                <Select
                  label="窗函数"
                  items={winTypes.map((w) => [w, windowNames[w]] as [typeof w, string])}
                  value={p.win}
                  change={(win) => setParam({ win, radius: undefined })}
                />
              </Field>
              <Field
                label={customBW ? '分析带宽' : '过采样率 OSR'}
                tip="动态指标只积分至采样频率除以 2 × OSR。OSR = 1 时分析全部奈奎斯特带宽。"
              >
                {customBW ? (
                  <NumberBox
                    label="分析带宽"
                    unit="kHz"
                    value={+(p.fs / 2 / p.osr / 1e3).toPrecision(11)}
                    min={1e-12}
                    max={p.fs / 2e3}
                    change={(bw) => setParam({ osr: p.fs / (2e3 * bw) })}
                  />
                ) : (
                  <Select
                    label="过采样率 OSR"
                    items={[1, 2, 4, 8, 16, 32, 64, 128, 256, 512].map(
                      (k) => [k, k === 1 ? '1×  (Nyquist)' : k + '×'] as [number, string],
                    )}
                    value={p.osr}
                    change={(osr) => setParam({ osr })}
                  />
                )}
              </Field>
              <button
                type="button"
                className={'more-settings ' + (expand ? 'open' : '')}
                onClick={() => more(!expand)}
                aria-expanded={expand}
              >
                高级设置
                <ChevronDown />
              </button>
              {expand && (
                <div className="extra-settings">
                  <Toggle
                    name="按带宽设置"
                    checked={customBW}
                    change={(v) => {
                      custom(v)
                      if (!v && ![1, 2, 4, 8, 16, 32, 64, 128, 256, 512].includes(p.osr)) setParam({ osr: 1 })
                    }}
                  />
                  <Field label="起始样本（从 0 计）">
                    <NumberBox
                      label="起始样本"
                      min={0}
                      step={1}
                      max={src.samples.length - 1}
                      value={p.start}
                      change={(start) => setParam({ start })}
                    />
                  </Field>
                  <div className="fft-position">
                    <button type="button" onClick={() => setParam({ start: 0 })}>
                      从头取样
                    </button>
                    <button
                      type="button"
                      disabled={src.samples.length < p.n * (p.frames ?? 1)}
                      onClick={() =>
                        setParam({ start: Math.max(0, src.samples.length - p.n * (p.frames ?? 1)) })
                      }
                    >
                      取最后一段
                    </button>
                  </div>
                  <Field
                    label="功率平均段数"
                    tip="将连续数据切分为多个等长且不重叠的区间，按频点平均线性功率。可选 1 至 128 段，受当前点数与起点限制。"
                  >
                    <Select
                      label="功率平均段数"
                      value={p.frames ?? 1}
                      items={Array.from(
                        {
                          length: Math.max(
                            p.frames ?? 1,
                            1,
                            Math.min(128, Math.floor((src.samples.length - p.start) / p.n)),
                          ),
                        },
                        (_, i) => i + 1,
                      ).map((k) => [k, k + ' 段 · ' + num(k * p.n) + ' 点'] as [number, string])}
                      change={(frames) => setParam({ frames })}
                    />
                  </Field>
                  <Field label="基波识别">
                    <Select
                      label="基波识别"
                      value={p.search ?? 'all'}
                      items={Object.entries(searchNames) as [SearchMode, string][]}
                      change={(search) => setParam({ search, fin: p.fin ?? a.tones[0].freq })}
                    />
                  </Field>
                  {p.search === 'manual' && (
                    <Field label="输入频率">
                      <NumberBox
                        label="输入频率"
                        min={0}
                        max={p.fs / 2e3}
                        value={+((p.fin ?? 0) / 1e3).toPrecision(12)}
                        change={(fin) => setParam({ fin: fin * 1e3 })}
                        unit="kHz"
                      />
                    </Field>
                  )}
                  <Field
                    label="直流保护点数"
                    tip="除 DC 外，再排除最低的若干交流频点。实际积分从下一个频点开始。"
                  >
                    <NumberBox
                      label="直流保护点数"
                      min={0}
                      max={p.n / 2}
                      step={1}
                      value={p.dcBins ?? 0}
                      change={(dcBins) => setParam({ dcBins })}
                      unit="bins"
                    />
                  </Field>
                  <Field label="谱线积分半宽" tip="基波、谐波和杂散的中心频点左右各取多少个频点。">
                    <Select
                      label="谱线积分半宽"
                      items={[
                        [-1, '自动 · ±' + widthFor(p.win)],
                        ...Array.from({ length: 17 }, (_, k) => [k, '± ' + k + ' bins'] as [number, string]),
                      ]}
                      value={p.radius ?? -1}
                      change={(v) => setParam({ radius: v < 0 ? undefined : v })}
                    />
                  </Field>
                  <Field label="最高谐波阶数">
                    <Select
                      label="最高谐波阶数"
                      items={[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]}
                      value={p.nh}
                      change={(nh) => setParam({ nh })}
                    />
                  </Field>
                  <Field
                    label="叠加对照"
                    tip="用相同采样率、点数和窗函数绘制另一条曲线。默认示例含一个额外的工艺角模拟数据集。"
                  >
                    <Select
                      label="叠加对照"
                      items={[
                        [0, '不叠加'],
                        ...sources.flatMap((s, i) =>
                          s !== src && Math.abs(a.p.fs - capturedRate(s)) <= 1e-8 * a.p.fs && !valid(s, a.p)
                            ? [[i + 1, s.alias || s.name] as [number, string]]
                            : [],
                        ),
                      ]}
                      value={compare ? sources.indexOf(compare) + 1 : 0}
                      change={(i) => onCompare(sources[i - 1])}
                    />
                  </Field>
                  <Field label="图表动态范围">
                    <Select
                      label="图表动态范围"
                      value={depth}
                      items={[80, 120, 160, 200, 240].map((k) => [k, k + ' dB'] as [number, string])}
                      change={setDepth}
                    />
                  </Field>
                  {compare && !other && (
                    <div className="small-note">对照的采样率或数据长度不匹配，请重新选择。</div>
                  )}
                </div>
              )}
              <div className="options">
                <Toggle name="标注谐波" checked={marks} change={toggle} />
                <Toggle name="显示噪声底" checked={floor} change={showFloor} />
                {a.p.osr > 1 && <Toggle name="仅显示带内" checked={band} change={zoomBand} />}
              </div>
              {dirty && (
                <div className="pending-fft">
                  <span>图表与导出仍用上次结果</span>
                  <button
                    className="plain"
                    type="button"
                    onClick={() => {
                      edit(a.p)
                      custom(![1, 2, 4, 8, 16, 32, 64, 128, 256, 512].includes(a.p.osr))
                    }}
                  >
                    撤销修改
                  </button>
                </div>
              )}
              {msg && (
                <div role="alert" className="error-text">
                  {msg}
                </div>
              )}
              <button type="submit" disabled={!!msg} className="button primary full-btn">
                <Play fill="currentColor" />
                {dirty ? '应用并分析' : '运行分析'}
              </button>
            </form>
          </Panel>
          <Panel cls="reading" title="采样信息" icon={<Activity />}>
            <dl>
              {[
                ['基波频率', hz(a.signalHz, 5)],
                ['分析带宽', hz(a.p.fs / a.p.osr / 2)],
                ['频率分辨率', hz(a.df, 3)],
                ['噪声谱斜率', Number.isFinite(a.slope) ? metric(a.slope, 1) + ' dB/dec' : '—'],
                ['采样时长', timeLabel(a.x.length / a.p.fs)],
                ['有效区间', num(a.p.start) + ' – ' + num(a.p.start + a.x.length - 1)],
                ['可用样本', num(src.samples.length)],
              ].map(([name, val]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>{val}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </div>
      </div>
    </>
  )
}

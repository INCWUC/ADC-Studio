import { scopeChannels, type Lane } from './scope'
import { type Source, type Params, analyze, type Analysis, normal, tau, hz, valid } from './dsp'
import {
  describe,
  extract,
  transitionCounts,
  type CaptureRecord,
  type FileInfo,
  type CaptureSettings,
} from './capture'
import { type Dataset, readWave } from './cadence'
import { issues } from './diagnostics'
import { type Trace, traceOf } from './figure'
import {
  measureLoop,
  runExperiment,
  scanPoints,
  type Baseline,
  type Experiment,
  type LoopConfig,
  type ScanMode,
  type ScanRow,
} from './nsLoop'
import type { SarConfig } from './sarCore'
import { filterRecord, type FirInput, type FirResult } from './fir'

export type Plan = { capture: CaptureRecord; params: Params }
export type Input = { file: File; plan: Plan; example?: boolean }
export type DelayOptions = { start: number; step: number; end: number; tolerance: number }
export type DelayRow = {
  phase: number
  sndr?: number
  enob?: number
  sfdr?: number
  changed?: number
  reason?: string
  near?: number
  peak?: number
  transitions?: number
}
export type Plateau = { lo: number; hi: number; pick: number }
export function choosePlateau(rows: DelayRow[], tolerance: number, digital: boolean): Plateau | undefined {
  const usable = (r: DelayRow) => !r.reason && Number.isFinite(r.sndr) && !r.near
  // Compare whole plateaux, so a single lucky FFT cannot set the reference level.
  const windows: (Plateau & { floor: number })[] = []
  let lo = 0
  for (let hi = 0; hi < rows.length; hi++) {
    const row = rows[hi]
    if (!usable(row)) {
      lo = hi + 1
      continue
    }
    if (hi && (row.peak !== rows[hi - 1].peak || (digital && (row.changed !== 0 || row.transitions)))) lo = hi
    for (; hi - lo >= 2; lo++) {
      const v = rows.slice(lo, hi + 1).map((r) => r.sndr!)
      const floor = Math.min(...v)
      if (Math.max(...v) - floor <= tolerance) {
        windows.push({ lo, hi, pick: Math.floor((lo + hi) / 2), floor })
        break
      }
    }
  }
  if (!windows.length) return
  const best = Math.max(...windows.map((w) => w.floor))
  return windows
    .filter((w) => w.floor >= best - tolerance)
    .sort((a, b) => b.hi - b.lo - (a.hi - a.lo) || b.floor - a.floor)[0]
}
export function delayCount(o: DelayOptions) {
  const n = Math.floor((o.end - o.start) / o.step + 1e-8) + 1
  if (!(o.step > 0 && Number.isFinite(n) && n >= 3 && n <= 201 && o.tolerance >= 0 && o.tolerance <= 10))
    throw Error('请设置正步长、3 至 201 个扫描点和 0 至 10 dB 容差。')
  return n
}
export function delayed(data: Dataset, info: FileInfo, plan: Plan, phase: number) {
  const s = {
    ...plan.capture.settings,
    n: plan.params.n,
    phaseSec: phase,
    win: plan.params.win,
    osr: plan.params.osr,
  }
  const { source } = extract(data, info, s, plan.params, plan.capture.requested)
  if (Math.abs(source.params.fs / plan.params.fs - 1) > 1e-6)
    throw Error('取样率与 FFT 标尺不符，请先恢复实际采样率。')
  source.params = { ...plan.params }
  const msg = valid(source, source.params)
  if (msg) throw Error(msg)
  return source
}
export function sweepDelay(
  data: Dataset,
  plan: Plan,
  opts: DelayOptions,
  progress: (done: number) => void = () => {},
) {
  const info = describe(data, plan.params),
    s = plan.capture.settings
  if (s.sampling === 'rows') throw Error('逐行数据没有可扫描的时间偏移，请选择固定采样率或时钟边沿。')
  const n = delayCount(opts),
    rows: DelayRow[] = []
  const period = plan.capture.minPeriod / (s.sampling === 'edge' ? s.stride : 1)
  if (opts.start <= -period || (s.sampling === 'grid' && opts.start < 0) || opts.end >= period)
    throw Error('扫描范围需在一个触发周期内，固定取样不允许负延时。')
  let previous: Float64Array | undefined
  let transitions: Uint32Array | undefined
  for (let i = 0; i < n; i++) {
    const phase = opts.start + i * opts.step
    const row: DelayRow = { phase }
    try {
      const src = delayed(data, info, plan, phase),
        c = src.capture!
      if (Math.abs(c.start - phase - (plan.capture.start - s.phaseSec)) > period * 1e-5)
        throw Error('起始边沿变化，请调整时间范围。')
      const a = analyze(src, src.params)
      if (src.bits) {
        transitions ??= transitionCounts(
          data,
          info,
          c.settings,
          src.times!.subarray(a.p.start, a.p.start + a.x.length),
          opts.start,
          opts.step,
          n,
        )
        row.transitions = transitions[i]
      }
      row.near = c.near
      if (a.reason || !Number.isFinite(a.sndr)) throw Error(a.reason || 'SNDR 不可用')
      row.sndr = a.sndr
      row.enob = a.enob
      row.sfdr = a.sfdr
      row.peak = a.peak
      if (a.clip) row.reason = '超出满量程'
      else if (c.deltaPct > 0.5) row.reason = '时钟间隔波动超过 0.5%'
      else if (c.near) row.reason = '位线靠近阈值'
      else if (a.stability.warnings.length) row.reason = a.stability.warnings.join('，')
      else if (a.sndr > 200) row.reason = '接近数值精度'
      if (previous && src.bits) {
        let changes = 0
        for (let j = 0; j < a.x.length; j++) if (previous[j] !== a.x[j]) changes++
        row.changed = changes / a.x.length
      }
      previous = a.x
    } catch (e) {
      row.reason = (e as Error).message
      previous = undefined
    }
    rows.push(row)
    progress(i + 1)
  }
  return { rows, window: choosePlateau(rows, opts.tolerance, !['volt', 'diff'].includes(s.mode)) }
}
export type DelayResult = ReturnType<typeof sweepDelay>

// Staggered bit transitions model a bus settling after EOC. This is a synthetic fixture.
export function delayExample() {
  const lines = ['time_ns,EOC,DOUT<11:0>']
  const code = (i: number) => Math.floor(2048 * (1 + 0.95 * Math.sin((tau * 83 * i) / 1024)))
  for (let i = 0; i < 1024; i++) {
    const v = code(i),
      old = code(i - 1)
    for (const [t, level, mask] of [
      [0, 0, 0],
      [9, 0, 15],
      [11, 1, 63],
      [14, 1, 255],
      [18, 1, 1023],
      [22, 1, 4095],
      [45, 1, 4095],
      [47, 0, 4095],
      [99, 0, 4095],
    ]) {
      lines.push([100 * i + t, level, (v & mask) | (old & ~mask)].join(','))
    }
  }
  return lines.join('\n')
}
export function corner(name: string) {
  const s = name.replace(/\.[^.]+$/, '').toUpperCase()
  const process = s.match(/(?:^|[^A-Z0-9])(TT|FF|SS|FS|SF|TYP|SLOW|FAST)(?=$|[^A-Z0-9])/i)?.[1] ?? ''
  const voltage = s.match(/(?:^|[^0-9])(\d+(?:[P.]\d+)?)(M?V)(?=$|[^A-Z0-9])/i)
  const vdd = voltage ? Number(voltage[1].replace('P', '.')) / (voltage[2] === 'MV' ? 1000 : 1) : undefined
  const temp = s.match(/(?:^|[^0-9.])([+-]?\d+(?:[P.]\d+)?)°?C(?=$|[^A-Z0-9])/i)?.[1]
  const run = s.match(/(?:^|[^A-Z0-9])(?:MC|MONTECARLO|RUN|SEED)[_=-]?(\d+)(?=$|[^A-Z0-9])/i)?.[1]
  return { process, vdd, temp: temp ? Number(temp.replace('P', '.')) : undefined, run }
}
export function pvtExamples() {
  const rng = normal(320)
  return ['TT_1.8V_27C', 'SS_1.62V_125C', 'FF_1.98V_-40C', 'FS_1.8V_27C', 'SF_1.8V_27C'].map((name, k) => {
    const lines = ['time_ns,DOUT<11:0>']
    for (let i = 0; i < 4096; i++) {
      const x = (tau * 251 * i) / 4096
      lines.push(
        i * 100 +
          ',' +
          Math.floor(
            2048 *
              (1 +
                0.94 * Math.sin(x) +
                [0.00006, 0.00052, 0.00019, 0.00012, 0.00013][k] * rng() +
                [0.00006, 0.00046, 0.00013, 0.00009, 0.00024][k] * Math.sin(2 * x)),
          ),
      )
    }
    return new File([lines.join('\n')], name + '.csv', { type: 'text/csv' })
  })
}
export function remap(info: FileInfo, c: CaptureRecord): CaptureSettings {
  const find = (name?: string) => {
    const match = info.channels.filter((ch) => ch.name === name)
    if (match.length !== 1) throw Error('找不到唯一的信号列 ' + name + '，请核对表头。')
    return match[0].id
  }
  const s = { ...c.settings },
    ids = c.channels.map(find)
  s.index = ids[0]
  if (s.mode === 'bits') {
    s.mapping = ids
    s.msb = true
  }
  if (s.mode === 'diff') s.minus = ids[1]
  if (s.sampling === 'edge') s.clock = find(c.clock)
  if (s.time >= 0) s.time = find(c.timeColumn)
  if (s.time === -2 && ids.some((i) => info.channels[i].axis < 0)) throw Error('缺少原始时间轴。')
  return s
}
export type BatchOptions = { params: Params; template?: Plan; automatic: boolean }
export function measure(data: Dataset, options: BatchOptions) {
  const { template } = options,
    base = template?.params ?? options.params
  const info = describe(data, base)
  const s = template ? remap(info, template.capture) : info.initial
  s.n = template || !options.automatic ? base.n : 0
  s.osr = base.osr
  s.win = base.win
  const { source } = extract(data, info, s, base, template?.capture.requested ?? 'auto')
  const p = { ...base, n: source.params.n, fs: source.params.fs }
  if (template && Math.abs(p.fs / base.fs - 1) > 1e-6)
    throw Error('采样率 ' + hz(p.fs, 7) + ' 与基准 ' + hz(base.fs, 7) + ' 不同，无法统一比较。')
  if (template) p.fs = base.fs
  source.params = p
  const a = analyze(source, p)
  if (a.reason || !Number.isFinite(a.sndr)) throw Error(a.reason || 'SNDR 不可用，请检查输入信号。')
  return a
}
export type Result = ReturnType<typeof summarize>
export function summarize(a: Analysis) {
  return {
    sndr: a.sndr,
    sfdr: a.sfdr,
    snr: a.snr,
    enob: a.enob,
    thd: a.thd,
    fin: a.tones[0].freq,
    peak: a.peak,
    level: a.tones[0].db,
    notes: issues(a).join(' / '),
    clip: a.clip,
    unstable: !!a.stability.warnings.length,
    fs: a.source.capture
      ? (a.source.capture.count - 1) / (a.source.capture.end - a.source.capture.start)
      : a.p.fs,
    signal: a.source.capture?.signal || '',
    method: a.source.capture?.method || '',
  }
}
export type BatchRow = ReturnType<typeof corner> & {
  index: number
  name: string
  result?: Result
  error?: string
}
export type Limits = { sndr: number; sfdr: number; enob: number }
export type Kpi = keyof Limits
export function grade(row: BatchRow, limits: Limits) {
  const v = row.result
  if (!v) return '失败'
  if (v.clip || v.unstable || v.sndr > 200) return '需复核'
  if ((Object.keys(limits) as Kpi[]).some((k) => v[k] < limits[k])) return '未达标'
  if (![v.sndr, v.sfdr, v.enob].every(Number.isFinite)) return '需复核'
  return '达标'
}
export function statistics(rows: BatchRow[], key: Kpi) {
  const validRows = rows.filter((x) => Number.isFinite(x.result?.[key]))
  const values = validRows.map((r) => r.result![key]),
    count = values.length
  const average = values.reduce((s, v) => s + v, 0) / count
  const sigma = count < 2 ? NaN : Math.sqrt(values.reduce((s, v) => s + (v - average) ** 2, 0) / (count - 1))
  const min = count ? Math.min(...values) : NaN
  return { count, average, sigma, min, worst: validRows.find((r) => r.result![key] === min) }
}
export function batchTable(rows: BatchRow[], limits: Limits, plan?: Plan) {
  const p = plan?.params
  const keys: Kpi[] = ['sndr', 'sfdr', 'enob']
  const minima = keys.map((k) => statistics(rows, k).min)
  return [
    [
      '文件',
      '工艺角',
      'VDD (V)',
      '温度 (°C)',
      'MC',
      '判定',
      'SNDR (dB)',
      'SFDR (dBc)',
      'ENOB (bit)',
      'SNR (dB)',
      'THD (dBc)',
      '输入频率 (Hz)',
      '基波 (dBFS)',
      '采样率 (Hz)',
      'FFT 点数',
      '窗函数',
      'OSR',
      '段数',
      '起点',
      '信号',
      '取样方式',
      '诊断 / 失败原因',
      'SNDR 下限',
      'SFDR 下限',
      'ENOB 下限',
      '最低指标',
    ],
    ...rows.map((r) => {
      const v = r.result
      const worst = keys
        .filter((k, i) => v?.[k] === minima[i])
        .join(' / ')
        .toUpperCase()
      return [
        r.name,
        r.process,
        r.vdd,
        r.temp,
        r.run,
        grade(r, limits),
        v?.sndr,
        v?.sfdr,
        v?.enob,
        v?.snr,
        v?.thd,
        v?.fin,
        v?.level,
        v?.fs,
        p?.n,
        p?.win,
        p?.osr,
        p?.frames ?? 1,
        p?.start,
        v?.signal,
        v?.method,
        r.error || v?.notes,
        limits.sndr,
        limits.sfdr,
        limits.enob,
        worst,
      ].map((x) => (typeof x === 'number' && !Number.isFinite(x) ? undefined : x))
    }),
  ]
}
export type Job =
  | { type: 'fir'; input: FirInput }
  | { type: 'loop'; p: LoopConfig; sar: SarConfig; compare: Baseline }
  | { type: 'loop-scan'; p: LoopConfig; sar: SarConfig; mode: ScanMode }
  | { type: 'scope'; file: File; plan: Plan }
  | { type: 'replace'; file: File; plan: Plan }
  | { type: 'sweep'; input: Input; opts: DelayOptions }
  | { type: 'apply'; input: Input; phase: number }
  | { type: 'batch'; files: File[]; options: BatchOptions }
  | { type: 'read'; file: File; plan: Plan; label?: string }
export type EventData =
  | { type: 'filtered'; result: FirResult }
  | { type: 'experiment'; result: Experiment }
  | { type: 'scan-row'; row: ScanRow }
  | { type: 'lanes'; lanes: Lane[] }
  | { type: 'row'; row: BatchRow; plan?: Plan }
  | { type: 'progress'; done: number }
  | { type: 'swept'; result: DelayResult }
  | { type: 'loaded'; source: Source }
  | { type: 'trace'; trace: Trace }
  | { type: 'done' }
export async function runJob(job: Job, send: (m: EventData) => void) {
  if (job.type === 'fir') {
    send({ type: 'filtered', result: filterRecord(job.input) })
  } else if (job.type === 'loop') {
    send({ type: 'experiment', result: runExperiment(job.p, job.sar, job.compare) })
  } else if (job.type === 'loop-scan') {
    for (const point of scanPoints(job.p, job.mode))
      send({ type: 'scan-row', row: measureLoop(point, job.sar) })
    send({ type: 'done' })
  } else if (job.type === 'scope' || job.type === 'replace') {
    const { file, plan } = job
    const data = await readWave(file, plan.capture.requested, () => {})
    const info = describe(data, plan.params)
    if (job.type === 'scope') send({ type: 'lanes', lanes: scopeChannels(data, info, plan.capture.settings) })
    else {
      const settings = remap(info, plan.capture)
      const { source } = extract(
        data,
        info,
        { ...settings, n: plan.params.n, win: plan.params.win, osr: plan.params.osr },
        plan.params,
        plan.capture.requested,
      )
      if (Math.abs(source.params.fs / plan.params.fs - 1) > 1e-6)
        throw Error('新文件采样率变化，请重新导入并检查时标。')
      source.params = { ...plan.params }
      const problem = valid(source, source.params)
      if (problem) throw Error(problem)
      send({ type: 'loaded', source })
    }
  } else if (job.type === 'batch') {
    let template = job.options.template
    for (const [index, file] of job.files.entries()) {
      const row: BatchRow = { name: file.name, index, ...corner(file.name) }
      try {
        const data = await readWave(file, template?.capture.requested ?? 'auto', () => {})
        const a = measure(data, { ...job.options, template })
        if (!template) template = { capture: a.source.capture!, params: a.p }
        row.result = summarize(a)
      } catch (e) {
        row.error = (e as Error).message
      }
      send({ type: 'row', row, plan: template })
    }
    send({ type: 'done' })
  } else if (job.type === 'read') {
    const data = await readWave(job.file, job.plan.capture.requested, () => {})
    const a = measure(data, { template: job.plan, params: job.plan.params, automatic: false })
    if (job.label) send({ type: 'trace', trace: traceOf(a, job.label) })
    else send({ type: 'loaded', source: a.source })
  } else {
    const { file, plan } = job.input
    const data = await readWave(file, plan.capture.requested, () => {})
    if (job.type === 'sweep')
      send({
        type: 'swept',
        result: sweepDelay(data, plan, job.opts, (done) => send({ type: 'progress', done })),
      })
    else send({ type: 'loaded', source: delayed(data, describe(data, plan.params), plan, job.phase) })
  }
}

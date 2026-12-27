import {
  type Analysis,
  hz,
  metric,
  num,
  searchNames,
  widthFor,
  noiseTrend,
  offsetCode,
  capturedRate,
} from './dsp'
import { timeLabel } from './capture'
function basicIssues(a: Analysis) {
  const warn: string[] = []
  if (a.reason) warn.push(a.reason + '，请检查采样率、OSR 与数据列。')
  if (a.stability.warnings.length)
    warn.push('分段检查发现' + a.stability.warnings.join('，') + '。请确认各段稳态一致，再使用平均频谱。')
  if (a.source.times && Math.abs(a.p.fs / capturedRate(a.source) - 1) > 1e-6)
    warn.push('频率轴已手动修改，取样数据与绝对时间未变。如需重新取样，请使用上方的重新取样按钮。')
  if (a.search !== 'all' && a.peak !== a.globalPeak)
    warn.push(
      '全谱最大峰位于 ' +
        hz(a.globalPeak * a.df) +
        '，当前按' +
        searchNames[a.search] +
        '识别基波。请核对输入。',
    )
  if (a.radius < widthFor(a.p.win) - 1) warn.push('当前积分半宽小于窗函数的主瓣范围，噪声和失真可能被高估。')
  if (a.clip) warn.push(num(a.clip) + ' 个样本超过满量程。请核对导入时的幅值归一化设置。')
  if (Math.abs(a.drift) > 3)
    warn.push(
      '首尾八分之一段的交流功率相差 ' +
        metric(Math.abs(a.drift), 1) +
        ' dB。请检查启动瞬态、输入幅度变化或截取位置。',
    )
  if (a.snr > 200 || a.sndr > 200)
    warn.push('噪声或失真已接近数值计算精度，极高的 dB 数值不能作为真实器件性能。')
  if (a.tones.some((t) => t.inside && t.overlap))
    warn.push(
      '带内谐波与直流或其他谱线的积分区间重叠，无法单独分离 SNR 与 THD。请增加点数、调整输入频率或缩小积分半宽。',
    )
  if (a.tones.slice(1).some((t) => t.edge))
    warn.push('谐波积分区间跨越带宽边界，已隐藏 SNR 与 THD。请调整带宽或增加点数。')
  else if (a.tones.slice(1).every((t) => !t.inside)) warn.push('指定谐波均在带外，带内 THD 不可用。')
  if (Math.abs(a.dc) > 0.1) warn.push('直流偏置超过满量程的 10%，FFT 前已扣除各段的加权均值。')
  return warn
}

export type Finding = {
  level: 'error' | 'warn' | 'info'
  title: string
  evidence: string
  action: string
  bin?: number
}
const cache = new WeakMap<Analysis, Finding[]>()
function shapeEvidence(a: Analysis) {
  if (
    a.tones.some((t) => (t.inside && t.overlap) || t.edge) ||
    a.leakage ||
    a.clip ||
    a.stability.warnings.length
  )
    return ''
  const describe = (
    scope: string,
    lo: number,
    hi: number,
    t: Pick<Analysis, 'slope' | 'slopeFit' | 'slopeGroups'>,
  ) =>
    t.slopeGroups >= 6 && t.slope >= 12 && t.slopeFit >= 0.8 && hi / lo >= 10
      ? scope +
        ' ' +
        hz(lo) +
        ' – ' +
        hz(hi) +
        ' 的 ' +
        t.slopeGroups +
        ' 组中位电平拟合为 ' +
        metric(t.slope, 1) +
        ' dB/dec，R² = ' +
        metric(t.slopeFit, 3) +
        '。'
      : ''
  const band = describe('带内', a.slopeLo, a.slopeHi, a)
  if (band || a.p.n < 512) return band
  const lo = Math.max(a.dcBins + 1, Math.ceil(a.p.n / 32)),
    hi = Math.floor((a.p.n * 3) / 8)
  const mask = new Int16Array(hi + 1)
  for (const tone of a.tones) mask.fill(1, Math.max(0, tone.bin - a.radius), tone.bin + a.radius + 1)
  const wide = describe('宽带复核', lo * a.df, hi * a.df, noiseTrend(a.spectrum, mask, a.df, lo, hi, 2048))
  return wide && wide + ' 此拟合独立于带内积分。'
}
export function diagnose(a: Analysis) {
  const prior = cache.get(a)
  if (prior) return prior
  const items: Finding[] = []
  const add = (
    title: string,
    evidence: string,
    action: string,
    bin?: number,
    level: Finding['level'] = 'warn',
  ) => items.push({ level, title, evidence, action, bin })
  const c = a.source.capture
  if (c) {
    if (c.settings.sampling === 'edge') {
      const varied = c.deltaPct > 0.5
      add(
        (c.clock || 'CLK') + (varied ? ' 周期波动' : ' 取样间隔'),
        '全记录间隔 ' +
          timeLabel(c.minPeriod, 7) +
          ' – ' +
          timeLabel(c.maxPeriod, 7) +
          '，相对均值最大偏差 ' +
          metric(c.deltaPct, 3) +
          '%。',
        varied ? '检查时钟阈值、触发沿与周期抖动。频率轴按平均间隔计算。' : '重复码本身不代表漏采。',
        undefined,
        varied ? 'warn' : 'info',
      )
    }
    if (c.near)
      add(
        '位线切换风险',
        num(c.near) + ' 个位电平与判决阈值的距离小于摆幅的 5%。',
        '打开延时扫描，选择远离跳变的稳定区间。',
      )
    if (c.maxGap * capturedRate(a.source) > 1.05)
      add(
        '插值跨度过大',
        '最长插值区间为 ' + timeLabel(c.maxGap) + '，超过一个采样周期。',
        '检查瞬态保存步长和 strobe 输出。',
      )
    for (const w of c.warnings)
      if (!/有波动|靠近判决阈值|个别插值区间|采样结果为常量|点超出满量程/.test(w))
        add('取样提示', w, '核对导入映射和时间范围。')
  }
  if (!a.reason) {
    const f = a.tones[0].freq
    const uncertain = a.p.win === 'Rectangular' && a.search !== 'manual'
    const off = a.leakage || a.offsetBins > 0.06
    const grid =
      (uncertain
        ? '矩形窗仅检查邻点能量。'
        : (a.search === 'manual' ? '指定' : '估算') + '偏移 ' + metric(a.offsetBins, 4) + ' bin。') +
      (a.leakage ? '邻点功率超过峰值的 −50 dBc，可能存在泄漏。' : '')
    add(
      off ? '相干性待核对' : '基波与频率栅格',
      grid + '最近整周期频率 ' + hz(a.peak * a.df, 7) + '，每段 ' + a.peak + ' 周期。',
      off ? '核对激励和采样率，调整至整数周期或使用低旁瓣窗。' : '请用实际激励频率确认相干性。',
      a.peak,
      off ? 'warn' : 'info',
    )
    const h2 = a.tones[1],
      h3 = a.tones[2]
    const resolved = (t: typeof h2) =>
      t && t.inside && !t.overlap && t.bin + a.radius <= a.last && Number.isFinite(t.dbc)
    const isolated = (t: typeof h2) =>
      resolved(t) &&
      t.db > -250 &&
      Number.isFinite(a.floor) &&
      t.db > a.floor + 10 * Math.log10((2 * a.radius + 1) / a.enbw) + 10
    if (isolated(h2) && h2.dbc > -75 && (!resolved(h3) || h2.dbc > h3.dbc + 3)) {
      add(
        '二次谐波突出',
        'HD2 ' +
          metric(h2.dbc) +
          ' dBc，折叠后位于 ' +
          hz(h2.freq, 5) +
          '。' +
          (resolved(h3) ? ' 高于 HD3 ' + metric(h2.dbc - h3.dbc, 1) + ' dB。' : ''),
        '先检查信号源谐波与泄漏，再核对差分两路的增益、偏置和建立时间。',
        h2.bin,
      )
    }
    if (isolated(h3) && h3.dbc > -70)
      add(
        '三次谐波突出',
        'HD3 ' + metric(h3.dbc) + ' dBc，位于 ' + hz(h3.freq, 5) + '。',
        '降低输入幅度复测，检查输入驱动和采样开关的非线性。',
        h3.bin,
      )
    const spur = a.spurs[0]
    if (
      spur &&
      !spur.order &&
      spur.dbc > -75 &&
      Math.abs(spur.freq - f) > (2 * a.radius + 1) * a.df &&
      Number.isFinite(a.floor) &&
      spur.db > a.floor + 16
    )
      add(
        '非谐波杂散',
        '最大杂散 ' + hz(spur.freq, 6) + '，相对基波 ' + metric(spur.dbc) + ' dBc。',
        '核对信号源、时钟馈通或交织失配，改变输入频率后对比杂散位置。',
        spur.bin,
      )
    const trend = shapeEvidence(a)
    if (trend)
      add(
        '噪声谱随频率上升',
        trend,
        '符合高频噪声上升的整形特征。请结合 NTF 与不同 OSR 的带内噪声复核，斜率不能单独确定阶数。',
        undefined,
        'info',
      )
    if (a.source.bits) {
      const top = 2 ** a.source.bits - 1
      let rails = 0,
        run = 0,
        longest = 0,
        prev = 0
      for (const x of a.x) {
        const v = offsetCode(x, a.source.bits)
        if (v === 0 || v === top) {
          rails++
          run = prev === v ? run + 1 : 1
          longest = Math.max(run, longest)
        } else run = 0
        prev = v
      }
      if (longest >= 3 && rails / a.x.length >= 0.005)
        add(
          '端码停留',
          '触及端码 ' + num(rails) + ' 次，最长连续 ' + longest + ' 点。',
          '可能存在饱和，也可能是低频大幅输入。降低激励幅度后检查波峰。',
        )
    }
  }
  cache.set(a, items)
  return items
}
export function issues(a: Analysis) {
  return [
    ...basicIssues(a),
    ...diagnose(a)
      .filter((d) => d.level !== 'info')
      .map((d) => d.title + ' · ' + d.evidence + ' ' + d.action),
  ]
}
export { basicIssues }

import { amp, dbp, defaults, normal, peakOffset, tau, type Analysis, type Source } from './dsp'
export type TonePlan = {
  count: number
  auto: boolean
  frequencies: number[]
  band: 'nyquist' | 'fft' | 'custom'
  low: number
  high: number
  radius: number
}
export const toneDefault: TonePlan = {
  count: 2,
  auto: true,
  frequencies: [],
  band: 'nyquist',
  low: 0,
  high: 0,
  radius: -1,
}
export function checkTones(p: TonePlan) {
  if (
    !p ||
    !Number.isInteger(p.count) ||
    p.count < 1 ||
    p.count > 8 ||
    typeof p.auto !== 'boolean' ||
    !Array.isArray(p.frequencies) ||
    p.frequencies.length > 8 ||
    ![p.low, p.high, ...p.frequencies].every((x) => Number.isFinite(x) && x >= 0 && x <= 5e13) ||
    !['nyquist', 'fft', 'custom'].includes(p.band) ||
    !Number.isInteger(p.radius) ||
    p.radius < -1 ||
    p.radius > 64
  )
    throw Error('请检查载波、积分区间和谱线半宽。')
}
export function twoTone(): Source {
  const n = 8192,
    fs = 8192e3,
    random = normal(237)
  const tones = [
    [1001, -8],
    [1123, -8],
    [879, -86],
    [1245, -86],
    [122, -95],
    [2124, -95],
    [2002, -98],
    [2246, -98],
  ]
  const samples = Float64Array.from({ length: n }, (_, i) =>
    tones.reduce((v, [k, db], j) => v + amp(db) * Math.sin((tau * k * i) / n + j * 0.223), 1e-8 * random()),
  )
  return {
    name: 'TwoTone_IM3_-78dBc.csv',
    samples,
    params: { ...defaults, n, fs },
    example: true,
    note: '双音算法示例 · F1 / F2 各 −8 dBFS · 近端 IM3 各 −78 dBc · IM2 各 −87 dBc',
  }
}
export function toneBounds(a: Analysis, p: TonePlan) {
  const lo = Math.max(a.dcBins + 1, p.band === 'custom' ? Math.ceil(p.low / a.df - 1e-8) : 1)
  const hi = p.band === 'fft' ? a.last : p.band === 'custom' ? Math.floor(p.high / a.df + 1e-8) : a.half
  const w = p.radius < 0 ? a.radius : p.radius
  return { lo, hi, w }
}
function detect(a: Analysis, p: TonePlan) {
  const { lo, hi, w } = toneBounds(a, p)
  const found: number[] = []
  const minDistance = Math.max(2, 2 * w + 1)
  for (let k = 0; k < p.count; k++) {
    let best = -1
    for (let j = lo + w; j <= Math.min(hi - w, Math.ceil(a.p.n / 2) - 1); j++) {
      const v = a.power[j]
      if (v <= 1e-28 || (best >= 0 && v <= a.power[best]) || v < a.power[j - 1] || v <= a.power[j + 1])
        continue
      if (found.some((x) => Math.abs(x - j) < minDistance)) continue
      best = j
    }
    if (best < 0 || (found.length && a.power[best] < a.power[found[0]] * 1e-3)) break
    found.push(best)
  }
  if (found.length !== p.count)
    throw Error(
      '只找到 ' + found.length + ' 条可分辨的候选载波。可改为手动指定频率、调整带宽或使用双音示例。',
    )
  return found.sort((x, y) => x - y).map((k) => (k + peakOffset(a.p.win, a.power, k, a.p.n)) * a.df)
}
export type Product = {
  label: string
  kind: 'F' | 'H' | 'IM2' | 'IM3' | 'IM3±' | '三音'
  frequency: number
  bin: number
  power: number
  status: string
  margin?: number
}
export function measureTones(a: Analysis, p: TonePlan) {
  checkTones(p)
  const { lo, hi, w } = toneBounds(a, p),
    fs = a.p.fs
  if (
    (p.band === 'custom' && (p.high > fs / 2 || p.high <= p.low)) ||
    hi > a.half ||
    hi - lo + 1 < (2 * w + 1) * p.count + 3
  )
    throw Error('积分范围应在 0 至 Fs/2 内，并留足载波和噪声频点。')
  const freq = p.auto ? detect(a, p) : p.frequencies.slice(0, p.count)
  if (freq.length !== p.count || freq.some((v) => v <= 0 || v >= fs / 2))
    throw Error('请逐项输入 0 到 Fs/2 之间的载波频率。')
  if (freq.some((v, i) => i && v <= freq[i - 1])) throw Error('请按频率从低到高填写互不相同的载波。')
  const lines: Product[] = []
  function line(kind: Product['kind'], label: string, f: number) {
    const wrap = Math.abs(f) % fs
    const frequency = Math.min(wrap, fs - wrap),
      bin = Math.round(frequency / a.df)
    const status = bin < lo || bin > hi ? '带外' : bin - w < lo || bin + w > hi ? '触及边界' : ''
    const row: Product = { kind, label, frequency, bin, status, power: 0 }
    // Mark both products when even one integration bin would be counted twice.
    if (bin + w >= lo && bin - w <= hi) {
      for (const other of lines)
        if (Math.abs(other.bin - bin) <= 2 * w) {
          if (kind === 'F' && other.kind === 'F')
            throw Error('载波积分区间重叠。请增加 FFT 点数或检查载波间距。')
          if (!row.status) row.status = '重叠'
          if (other.kind !== 'F' && !other.status) other.status = '重叠'
        }
    }
    if (!status) for (let k = bin - w; k <= bin + w; k++) row.power += a.power[k]
    lines.push(row)
    return row
  }
  const carriers = freq.map((f, i) => line('F', 'F' + (i + 1), f))
  if (carriers.some((t) => t.status)) throw Error('载波或其积分区间超出所选带宽，请调整带宽或载波位置。')
  if (carriers.some((t) => t.power < 1e-28)) throw Error('所选频点没有足够的载波能量。')
  const maxPower = Math.max(...carriers.map((t) => t.power))
  const total = carriers.reduce((s, t) => s + t.power, 0)
  for (let i = 0; i < freq.length; i++) {
    const x = freq[i],
      u = 'F' + (i + 1)
    for (let j = i + 1; j < freq.length; j++) {
      const y = freq[j],
        v = 'F' + (j + 1)
      line('IM3', '2' + u + '−' + v, 2 * x - y)
      line('IM3', '2' + v + '−' + u, 2 * y - x)
      line('IM2', v + '−' + u, y - x)
      line('IM2', v + '+' + u, y + x)
      line('IM3±', '2' + u + '+' + v, 2 * x + y)
      line('IM3±', '2' + v + '+' + u, 2 * y + x)
      for (let k = j + 1; k < freq.length; k++)
        for (const s of [1, -1])
          for (const q of [1, -1])
            line(
              '三音',
              u + (s < 0 ? '−' : '+') + v + (q < 0 ? '−' : '+') + 'F' + (k + 1),
              x + s * y + q * freq[k],
            )
    }
    line('H', '2' + u, 2 * x)
    line('H', '3' + u, 3 * x)
  }
  let noise = 0,
    spur = 0,
    spurBin = 0
  const excluded = new Uint8Array(a.half + 1)
  for (const v of carriers) excluded.fill(1, v.bin - w, v.bin + w + 1)
  for (let k = lo; k <= hi; k++) {
    if (excluded[k]) continue
    const v = a.power[k]
    noise += v
    if (
      (k > lo && !excluded[k - 1] && v < a.power[k - 1]) ||
      (k < hi && !excluded[k + 1] && v <= a.power[k + 1])
    )
      continue
    let value = 0
    for (let j = Math.max(k - w, lo); j <= Math.min(hi, k + w); j++) if (!excluded[j]) value += a.power[j]
    if (value > spur) {
      spur = value
      spurBin = k
    }
  }
  const ratio = (x: number, y: number) => (x > 1e-28 && y > 1e-28 ? dbp(x) - dbp(y) : NaN)
  // Avoid labelling ordinary background power as an intermodulation product.
  // A local median is robust to unrelated lines. Never subtract it from a
  // measured power or change the noise used for SNDR and SFDR.
  for (const row of lines) excluded.fill(1, Math.max(0, row.bin - w), row.bin + w + 1)
  for (const row of lines) {
    if (row.status || row.kind === 'F') continue
    const bins: number[] = []
    const span = Math.max(48, 3 * w)
    for (let j = Math.max(lo, row.bin - span); j <= Math.min(hi, row.bin + span); j++)
      if (!excluded[j]) bins.push(a.power[j])
    if (bins.length < 12) {
      row.status = '邻域不足'
      continue
    }
    bins.sort((x, y) => x - y)
    const middle = bins.length >> 1
    const median = 0.5 * (bins[middle] + bins[(bins.length - 1) >> 1])
    row.margin = dbp(row.power) - dbp(median * (2 * w + 1))
    if (row.power <= 1e-28 || row.margin < 6) row.status = '接近背景'
  }
  const combined = (kind: Product['kind']) => {
    const rows = lines.filter((v) => v.kind === kind)
    return !rows.length || rows.some((x) => x.status || x.power < 1e-28)
      ? NaN
      : ratio(
          rows.reduce((s, v) => s + v.power, 0),
          total,
        )
  }
  const count = hi - lo + 1 - (2 * w + 1) * freq.length
  const weak = carriers.some((t) => t.power / Math.max(1e-30, (noise * (2 * w + 1)) / count) < 10)
  const products = lines.map((v) => ({
    ...v,
    db: v.status || v.power <= 1e-28 ? NaN : dbp(v.power),
    dbc: v.status ? NaN : ratio(v.power, maxPower),
  }))
  return {
    lo,
    hi,
    w,
    freq,
    products,
    weak,
    total,
    noise,
    spurBin,
    spur,
    sndr: ratio(total, noise),
    sfdr: ratio(maxPower, spur),
    imd3: combined('IM3'),
    imd2: combined('IM2'),
    reference: dbp(maxPower),
  }
}
export type ToneResult = ReturnType<typeof measureTones>

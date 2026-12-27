import { hz } from './dsp'
import data from '../data/survey.json'
import { indexText, linkedArticles, publicationDOI } from './literature'

// Keep the original Survey labels intact. A converter can belong to several
// families, even when only one of them determines its colour on the map.
const labels = {
  SAR: ['逐次逼近', 'var(--trace-blue)'],
  'NS-SAR': ['噪声整形 SAR 候选', 'var(--trace-rose)'],
  Pipeline: ['流水线', 'var(--trace-teal)'],
  ΣΔ: ['Sigma-Delta / ΔΣ', 'var(--trace-violet)'],
  其他: ['未归入上述类型的记录', 'var(--quiet)'],
  SS: ['单斜率 Single-Slope', 'var(--trace-orange)'],
  Flash: ['全并行', 'light-dark(#b23ab2, #ed89e5)'],
  VCO: ['压控振荡器', 'light-dark(#0087aa, #52dafa)'],
  TI: ['时间交织', 'light-dark(#648a12, #bae36a)'],
  Folding: ['折叠式', 'var(--orange)'],
  'Two-Step': ['两步式', 'var(--teal)'],
  'Time-based': ['时间域', 'var(--violet)'],
  Incremental: ['增量式', 'var(--red)'],
  Subranging: ['子量程', 'var(--blue)'],
  Algorithmic: ['算法式', 'var(--green)'],
} as const
export type Family = keyof typeof labels
export const families = Object.keys(labels) as Family[]
export const color = (family: Family) => labels[family][1]
export const description = (family: Family) => labels[family][0]

export function classify(arch: string, title: string) {
  const tags: Family[] = []
  // NS-SAR is the existing title-assisted candidate search. Don't infer a
  // converter's other architectures from mentions of internal quantizers.
  if (/SAR/i.test(arch + ' ' + title) && /noise[\s-]*shap|ns[\s-]*sar|sar[\s-]*ns/i.test(title))
    tags.push('NS-SAR')
  if (/single[\s-]*slope|\bSS\b/i.test(arch)) tags.push('SS')
  if (/pipe/i.test(arch)) tags.push('Pipeline')
  if (/\bSD(?:CT|SC|DT)\b/i.test(arch)) tags.push('ΣΔ')
  if (/\bSAR\b/i.test(arch)) tags.push('SAR')
  if (/flash/i.test(arch)) tags.push('Flash')
  if (/\bVCO\b/i.test(arch)) tags.push('VCO')
  if (/folding/i.test(arch)) tags.push('Folding')
  if (/two-step/i.test(arch)) tags.push('Two-Step')
  if (/time-based/i.test(arch)) tags.push('Time-based')
  if (/incremental/i.test(arch)) tags.push('Incremental')
  if (/subranging/i.test(arch)) tags.push('Subranging')
  if (/algorithmic/i.test(arch)) tags.push('Algorithmic')
  if (/\bTI\b/i.test(arch)) tags.push('TI')
  if (!tags.length) tags.push('其他')
  return tags
}

export const papers = data.map((p, index) => {
  const tags = classify(p.arch, p.title)
  const doi = publicationDOI(p)
  const article = linkedArticles.get(index)
  const text = indexText(
    [p.authors, p.title, p.year, doi, p.venue, p.id, p.arch, ...tags, ...tags.map(description)].join(' '),
  )
  return { ...p, doi, index, tags, article, text: text + ' ' + (article?.text ?? '') }
})
export type Paper = (typeof papers)[number]
export const displayFamily = (p: Paper, selected: Family[]) =>
  p.tags.find((tag) => selected.includes(tag)) ?? p.tags[0]

export type Dimension = 'fs' | 'bw'
export const dimensions: Dimension[] = ['fs', 'bw']
export const quantity = { fs: '采样速度', bw: '信号带宽' }
export const rate = (fs: number) => hz(fs).replace('Hz', 'S/s')
export const units = (d: Dimension) =>
  ['', 'k', 'M', 'G'].map((prefix) => prefix + (d === 'fs' ? 'S/s' : 'Hz'))

export type Bounds = { min: string; max: string; unit: number; custom?: boolean }
export const unrestricted: Bounds = { min: '', max: '', unit: 2 }
export const emptyRanges = { fs: unrestricted, bw: unrestricted }

export function presets(d: Dimension): Bounds[] {
  const u = d === 'fs' ? 2 : 1
  return [
    unrestricted,
    { min: '', max: '1', unit: u },
    { min: '1', max: '10', unit: u },
    { min: '10', max: '100', unit: u },
    { min: '100', max: '1000', unit: u },
    { min: '1', max: '10', unit: u + 1 },
    { min: '10', max: '100', unit: u + 1 },
    { min: '100', max: '', unit: u + 1 },
  ]
}

// Use decimal units and inclusive endpoints. Remove roundoff introduced by
// rescaling (e.g. 0.00003 MS/s must still include exactly 30 S/s).
function scaled(text: string, exponent: number) {
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text.trim())) return NaN
  return Number((Number(text) * 1000 ** exponent).toPrecision(15))
}
export function convertUnit(range: Bounds, unit: number) {
  const convert = (s: string) => {
    const n = scaled(s, range.unit - unit)
    return Number.isFinite(n) ? String(n) : s
  }
  return { ...range, unit, min: convert(range.min), max: convert(range.max) }
}
export function interval({ min, max, unit }: Bounds) {
  const low = min.trim() ? scaled(min, unit) : 0
  const high = max.trim() ? scaled(max, unit) : Infinity
  const error =
    !Number.isFinite(low) || (max.trim() && !Number.isFinite(high))
      ? '请输入非负数'
      : low > high
        ? '下限不能高于上限'
        : ''
  const active = !!(min.trim() || max.trim())
  return {
    low,
    high,
    error,
    active,
    includes: (v: number | null) => !active || (v !== null && !error && v >= low && v <= high),
  }
}

import docs from '../data/nssar.json'
import survey from '../data/survey.json'

type SurveyPoint = (typeof survey)[number]
type Doc = (typeof docs)[number]

// 10.7 shares the DOI of 10.3 in Murmann rev. 2026-08-01. This single override
// requires the reviewed session, DOI, title and author. Keep the source intact.
export function publicationDOI(p: SurveyPoint) {
  if (
    p.venue === 'ISSCC' &&
    p.year === 2023 &&
    p.id === '10.7' &&
    p.doi.toLowerCase() === '10.1109/isscc42615.2023.10067687' &&
    p.authors.startsWith('Yanbo Zhang,') &&
    p.title.toLowerCase() ===
      'a single-channel 70db-sndr 100mhz-bw 4th-order noise-shaping pipeline sar adc with residue amplifier error shaping'
  ) {
    return '10.1109/isscc42615.2023.10067689'
  }
  return p.doi
}

// Positions identify workpoints only within this build. Never join on a title
// alone, since the conference and journal versions can share the same title.
const pointIds = new Map<string, number[]>()
survey.forEach((p, index) => {
  const doi = publicationDOI(p).trim().toLowerCase()
  if (doi) pointIds.set(doi, [...(pointIds.get(doi) ?? []), index])
})

const normalize = (s: string) =>
  s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/https?:\/\/(?:dx\.)?doi\.org\/|doi\s*[:：]\s*/g, '')
    .replace(/[‐‑‒–—−]/g, '-')
    .replace(/µ/g, 'μ')
    .replace(/tcas[\s-]*(?:ii\b|2\b)/g, 'tcas2')
    .replace(/tcas[\s-]*(?:i\b|1\b)/g, 'tcas1')
    .replace(/oj[\s-]*sscs/g, 'ojsscs')
    .replace(/\bns[\s-]*sar\b/g, 'ns-sar')
    .replace(/noise[\s-]*shap(?:ed|ing)/g, 'noise-shaping')
    .replace(/error[\s-]*feedback/g, 'error-feedback')
    .replace(/k\s*t\s*\/\s*c/g, 'kt/c')
    .replace(/\s+/g, ' ')
    .trim()

const aliases: [RegExp, string][] = [
  [/\bns-sar\b|noise-shaping.{0,24}\bsar\b|\bsar\b.{0,24}noise-shaping/, 'ns-sar 噪声整形 逐次逼近'],
  [/\bef\b|error-feedback|误差反馈|误差回授/, 'ef error-feedback 误差反馈 误差回授'],
  [/\bciff\b|cascade of integrators with feed[\s-]*forward/, 'ciff 积分器级联前馈'],
  [
    /\bmes\b|mismatch(?:[\s-]error)?[\s-]shaping|失配(?:误差)?整形/,
    'mes 失配整形 失配误差整形 mismatch shaping',
  ],
  [/\bdem\b|dynamic element matching|动态元件匹配/, 'dem 动态元件匹配'],
  [/passive|无源/, 'passive 无源'],
  [/\bactive\b|有源/, 'active 有源'],
  [/pipelin|流水/, 'pipeline 流水线'],
  [/time[\s-]*interleav|\bti\b|时间交织|时间交错/, 'ti time-interleaved 时间交织 时间交错'],
  [/continuous[\s-]*time|\bct\b|连续时间/, 'ct continuous-time 连续时间'],
  [/band[\s-]*pass|带通/, 'bandpass 带通'],
  [/kt\/c|采样热噪声/, 'kt/c 采样热噪声'],
  [/dynamic amplifi|动态放大/, 'dynamic amplifier 动态放大'],
  [/mismatch|失配/, 'mismatch 失配'],
  [/calibrat|校准/, 'calibration 校准'],
  [/incremental|增量/, 'incremental 增量'],
  [/oversampl|过采样/, 'oversampling 过采样'],
  [/delta[\s-]*sigma|sigma[\s-]*delta|δσ|σδ/, 'δσ σδ delta-sigma sigma-delta deltasigma sigmadelta'],
]
export function indexText(text: string) {
  const raw = normalize(text)
  return [raw, ...aliases.filter(([pattern]) => pattern.test(raw)).map(([, words]) => words)].join(' ')
}

// A short circuit acronym like EF must not match "reference" or an author's name.
const symbols =
  /^(ef|ti|ct|dt|dr|dem|mes|sar|ss|ciff|crff|fir|iir|dwa|vco|fia|ntf|osr|tcas1|tcas2|jssc|isscc|vlsi|mash|vga)$/
export function matcher(q: string) {
  const tests = normalize(q)
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => {
      if (symbols.test(token)) {
        const re = new RegExp('\\b' + token + '\\b')
        return (s: string) => re.test(s)
      }
      return (s: string) => s.includes(token)
    })
  return (s: string) => tests.every((check) => check(s))
}

function enrich(d: Doc) {
  const points = d.doi ? (pointIds.get(d.doi.toLowerCase()) ?? []) : []
  const text =
    indexText([d.title, d.architecture, d.tags.join(' '), d.contribution].join(' ')) +
    ' ' +
    normalize(
      [
        d.id,
        d.authors,
        d.year,
        d.doi,
        d.venue,
        d.short,
        d.kind,
        d.scope,
        d.reading,
        ...points.map((n) => survey[n].id),
      ].join(' '),
    )
  return { ...d, points, text }
}
export const publications = docs
  .map(enrich)
  .sort(
    (a, b) =>
      b.year - a.year || Number(!!b.contribution) - Number(!!a.contribution) || a.id.localeCompare(b.id),
  )
export type Publication = (typeof publications)[number]
export const linkedArticles = new Map<number, Publication>()
for (const d of publications) for (const pos of d.points) linkedArticles.set(pos, d)
export const linkedCount = publications.filter((p) => p.points.length).length

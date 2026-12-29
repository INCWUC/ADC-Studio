import {
  publicationDoi,
  linkPoints,
  normalizedText as normalize,
  searchIndex as indexText,
  matcher,
} from '../_build/adc-kernel.mjs'
export { indexText, matcher }
import docs from '../data/nssar.json'
import survey from '../data/survey.json'

type SurveyPoint = (typeof survey)[number]
type Doc = (typeof docs)[number]

// 10.7 shares the DOI of 10.3 in Murmann rev. 2026-08-01. This single override
// requires the reviewed session, DOI, title and author. Keep the source intact.
export function publicationDOI(p: SurveyPoint) {
  return publicationDoi(p.venue, p.year, p.id, p.doi, p.authors, p.title)
}
const linked = linkPoints(
  survey.map(publicationDOI),
  docs.map((d) => d.doi ?? ''),
)
function enrich(d: Doc, i: number) {
  const points = linked[i]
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

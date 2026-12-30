import {
  publicationDoi,
  publicationCatalog,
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
// JSON stores absent fields as null. The native catalog uses empty
// strings and returns positions so the original public objects stay intact.
export type Citation = { [K in keyof Doc]: NonNullable<Doc[K]> }
const citation = (d: Doc): Citation => ({
  ...d,
  volume: d.volume ?? '',
  issue: d.issue ?? '',
  pages: d.pages ?? '',
  doi: d.doi ?? '',
  copy: d.copy ?? '',
  architecture: d.architecture ?? '',
  contribution: d.contribution ?? '',
})
export const catalog = publicationCatalog(survey, docs.map(citation))
export type Article = (typeof catalog.articles)[number]
export const publications = catalog.articles.map(({ position, points, text }) => ({
  ...docs[position],
  points,
  text,
}))
export type Publication = (typeof publications)[number]
export const linkedArticles = new Map<number, Publication>()
for (const d of publications) for (const pos of d.points) linkedArticles.set(pos, d)
export const linkedCount = catalog.linked

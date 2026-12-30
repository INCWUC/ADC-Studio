import { articleList, citationDetail } from '../_build/adc-view.mjs'
import { Modal } from './ui'
import { catalog, type Article } from './literature'
import points from '../data/survey.json'

type OpenPoint = (index: number) => void
export function ArticleDialog({
  doc,
  close,
  openPoint,
}: {
  doc: Article
  close: () => void
  openPoint: OpenPoint
}) {
  const d = doc.doc
  return (
    <Modal title={d.id + '　·　' + d.kind + '　·　' + d.reading} usage="citation" close={close} wide>
      {citationDetail(doc, points, openPoint)}
    </Modal>
  )
}
export function Bibliography(props: {
  results: Article[]
  show: (a: Article) => void
  openPoint: OpenPoint
  page: number
  flip: (n: number) => void
  clear: () => void
}) {
  return articleList({ ...props, catalog, points })
}

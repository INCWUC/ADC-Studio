import { fomPage, researchPage } from '../_build/adc-view.mjs'
import sourceTable from '../data/survey.json'
import { catalog } from './literature'
import { papers } from './survey'
import type { Analysis } from './dsp'
import { Modal, type Notify } from './ui'
import { familyOptions, Scatter } from './surveyMap'
import { DesignEditor } from './benchmarkView'
import { DesignCompare } from './designCompare'
import {
  appendDesigns,
  designIndex,
  designLetter,
  designList,
  editDesignPoint,
  emptyBenchmark,
  pointInfo,
} from './benchmark'

type Props = { id: string; selected: number[]; choose: (x: number[]) => void; a: Analysis; notify: Notify }
function Collection({ id, selected, choose, a, notify }: Props) {
  return researchPage({
    id,
    selected,
    choose,
    notify,
    papers,
    catalog,
    points: sourceTable,
    families: familyOptions,
    empty: emptyBenchmark,
    describe: (bench) => ({
      design: bench.design ? pointInfo(bench.design) : undefined,
      factor: bench.factor,
      nearby: bench.view !== 'all',
      group: !!bench.group,
      index: designIndex(bench),
      count: designList(bench).length,
    }),
    reset: (bench) => ({ ...bench, view: 'all' }),
    map_view: (props) => <Scatter {...props} notify={notify} />,
    compare: (bench, update, edit) => <DesignCompare bench={bench} update={update} edit={edit} />,
    editor(bench, index, update, close) {
      const points = designList(bench)
      const adding = index === points.length
      return (
        <DesignEditor
          a={a}
          current={points[index] ?? null}
          suggested={adding && bench.design ? '设计 ' + designLetter(index) : undefined}
          close={close}
          apply={(point) => {
            if (adding && point) {
              const next = appendDesigns(bench, [point])
              update(bench.design && next.view === 'zoom' ? { ...next, view: 'near' } : next)
            } else update(editDesignPoint(bench, index, point))
          }}
        />
      )
    },
    modal: (title, usage, close, children) => (
      <Modal title={title} usage={usage} close={close} wide>
        {children}
      </Modal>
    ),
  })
}
function FoM({ a }: Props) {
  return fomPage(a)
}
export function Research(p: Props) {
  return p.id === 'fom' ? <FoM {...p} /> : <Collection {...p} />
}

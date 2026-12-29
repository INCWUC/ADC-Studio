import * as kernel from '../_build/adc-kernel.mjs'
import { type Network, type Strategy } from './sarCore'
import { type Dataset } from './cadence'
import { type Lane, scopeLane } from './scope'

export type SwitchStep = {
  vp: number
  vn: number
  diff: number
  cm: number
  code: number
  decision: number
  energy: number
  charge: number[]
  state: string[]
}
export const patternItems: [string, string][] = [
  ['mcs', 'M → 低 / 高'],
  ['mono', '高 → 单侧低'],
  ['up', '低 → 单侧高'],
  ['split', '双半阵列'],
  ['hold', '保持原位'],
]
export function switching(a: Network, mode: Strategy, input = a.c.input, record = true) {
  return kernel.switching(a, mode, input, record)
}
export type AlignOptions = {
  clk: number
  vp: number
  vn: number
  bit: number
  level: number
  delay: number
  skip: number
  fall: boolean
}
function lane(d: Dataset, id: number): Lane {
  const col = d.cols[id],
    axis = d.cols[col?.clockOf ?? -1]
  if (
    !col ||
    !axis ||
    axis.v.length !== col.v.length ||
    !axis.v.every((x, i) => Number.isFinite(x) && (!i || x >= axis.v[i - 1]))
  )
    throw Error('请检查信号列及对应的单调时间轴。')
  return {
    id,
    name: col.name,
    t: axis.v,
    v: col.v,
    scale: axis.scale || 1,
    unit: 'V',
    bus: false,
    hold: col.kind === 'logic' || col.kind === 'bus',
  }
}
export function alignTrace(data: Dataset, s: AlignOptions, n: number) {
  const clk = lane(data, s.clk),
    vp = lane(data, s.vp),
    vn = lane(data, s.vn),
    bit = s.bit < 0 ? null : lane(data, s.bit)
  if (new Set([s.clk, s.vp, s.vn, s.bit]).size !== 4) throw Error('时钟、两路顶板与判决信号必须独立。')
  return kernel
    .alignTrace(
      scopeLane(clk),
      scopeLane(vp),
      scopeLane(vn),
      scopeLane(bit ?? clk),
      !!bit,
      n,
      s.skip,
      s.fall,
      s.level,
      s.delay,
    )
    .map((r) => ({ ...r, decision: r.decision < 0 ? undefined : r.decision }))
}
export function alignmentExample(rows: SwitchStep[]) {
  const lines = ['time_ns,CLK,VP,VN,DEC']
  rows.forEach((r, i) => {
    for (const [j, b] of [
      [0, 0],
      [1, 0],
      [3, 1],
      [6, 1],
      [8, 0],
    ])
      lines.push([i * 10 + j, b, r.vp, r.vn, r.decision].join(','))
  })
  return lines.join('\n')
}

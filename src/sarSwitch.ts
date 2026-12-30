import * as kernel from '../_build/adc-kernel.mjs'
import { type Network, type Strategy } from './sarCore'
import { type Dataset } from './cadence'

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
export function alignTrace(data: Dataset, s: AlignOptions, n: number) {
  return kernel
    .alignTrace(data, s, n)
    .map((r) => ({ ...r, decision: r.decision < 0 ? undefined : r.decision }))
}
export const alignmentExample = kernel.alignmentExample

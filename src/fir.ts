import * as kernel from '../_build/adc-kernel.mjs'
import { type WindowName } from './dsp'

export type FirPlan = { factor: number; taps: number; pass: number; cyclic: boolean }
export const ratios = [2, 4, 8, 16, 32, 64, 128]
export const firDefault: FirPlan = { factor: 0, taps: 127, pass: 0.8, cyclic: false }
export function checkFir(p: FirPlan) {
  if (!kernel.validFilter(p)) throw Error('抽取设置不合法。')
}
export const actualPlan = kernel.actualPlan
export function halfband(n: number) {
  const b = kernel.halfband(n)
  if (!b) throw Error('不支持的半带滤波器长度。')
  return b
}
export function firResponse(p: FirPlan) {
  checkFir(p)
  const r = kernel.firResponse(p)
  if (!r) throw Error('需要明确的抽取倍率。')
  return r
}
export const decimate = kernel.decimate
export type FirInput = {
  x: Float64Array
  p: FirPlan
  fs: number
  start: number
  name: string
  win: WindowName
  fin: number
  nh: number
}
export const filterRecord = kernel.filterRecord
export type FirResult = ReturnType<typeof filterRecord>

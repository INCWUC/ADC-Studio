import * as kernel from '../_build/adc-kernel.mjs'
import { analyze, defaults, num, type Source, type WindowName } from './dsp'

export type FirPlan = { factor: number; taps: number; pass: number; cyclic: boolean }
export const ratios = [2, 4, 8, 16, 32, 64, 128]
export const firDefault: FirPlan = { factor: 0, taps: 127, pass: 0.8, cyclic: false }
export function checkFir(p: FirPlan) {
  if (
    !p ||
    !(p.factor === 0 || ratios.includes(p.factor)) ||
    ![31, 63, 127, 255].includes(p.taps) ||
    ![0.5, 0.6, 0.7, 0.8, 0.9].includes(p.pass) ||
    typeof p.cyclic !== 'boolean'
  )
    throw Error('抽取设置不合法。')
}
export function actualPlan(p: FirPlan, osr: number) {
  return { ...p, factor: p.factor || kernel.autoFactor(osr) }
}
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
export function decimate(x: Float64Array, p: FirPlan) {
  checkFir(p)
  if (!p.factor) throw Error('请先确定抽取倍率。')
  if (p.cyclic && x.length % p.factor)
    throw Error('周期延拓要求点数能被倍率整除，请调整 FFT 点数或改用有效区间。')
  const y = kernel.decimate(x, p)
  if (!y)
    throw Error(
      '抽取后不足 64 点。此设置至少需要 ' +
        num(kernel.minimumInput(p)) +
        ' 个输入样本，请增加点数或降低倍率。',
    )
  return y
}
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
export function filterRecord({ x, p, fs, start, name, win, fin, nh }: FirInput) {
  const y = decimate(x, p)
  const rate = fs / p.factor,
    n = y.samples.length
  const inBand = fin >= rate / n && fin < (rate * p.pass) / 2
  if (rate < 0.001) throw Error('抽取后的采样率小于 0.001 Hz。')
  const times = kernel.outputTimes(y, fs, start, p.factor)
  if (!times) throw Error('输出时间精度不足，请将输入时间轴平移至零附近。')
  const source: Source = {
    samples: y.samples,
    times,
    name: name.replace(/\.[^/.]+$/, '') + '_FIRx' + p.factor + '.csv',
    params: {
      ...defaults,
      fs: rate,
      n,
      osr: 1 / p.pass,
      win: p.cyclic ? win : 'BH7',
      nh,
      ...(inBand ? { search: 'manual', fin } : { search: 'band' }),
    },
    note:
      '多级 2× 半带 FIR · 每级 ' +
      p.taps +
      ' 抽头 · ' +
      (p.cyclic ? '周期延拓' : '裁去瞬态') +
      ' · 时间已补偿群延迟',
  }
  return {
    a: analyze(source, source.params),
    counts: y.counts,
    first: y.first,
    inBand,
    response: firResponse(p),
  }
}
export type FirResult = ReturnType<typeof filterRecord>

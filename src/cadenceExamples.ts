// Synthetic transient captures for the offline quick-start. No proprietary design data.
export const examples = [
  { fmt: 'spectre', name: 'Spectre_12bit.csv', label: 'Spectre CSV', sub: '共用时间轴 · 12 位码字' },
  { fmt: 'viva', name: 'ViVA_Differential.csv', label: 'ViVA CSV', sub: '差分输出 · 独立 X/Y 列' },
  { fmt: 'vcsv', name: 'ViVA_DOUT_EOC.vcsv', label: 'ViVA VCSV', sub: '12 位总线 · EOC 时钟' },
] as const
export { cadenceSample } from '../_build/adc-kernel.mjs'

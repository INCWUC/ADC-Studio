import { nativeLoop, type loopTheory, type LoopConfig, type LoopRun } from './nsLoop'
import { type Network, type SarConfig } from './sarCore'
import { probePage, loopScan, loopNodes, loopResponse } from '../_build/adc-view.mjs'
import { useScanDriver } from './loopScan'
type Probe = { p: LoopConfig; r: LoopRun; a: Network }
const nativeRun = (r: LoopRun) => ({ ...r, samples: r.source.samples })
export function saveNodes({ r, a }: Probe) {
  loopNodes(nativeRun(r), a, r.source.params.fs)
}
export function ProbePanel({ p, r, a }: Probe) {
  return probePage({ p: nativeLoop(p), r: nativeRun(r), a, fs: r.source.params.fs })
}
export function ResponsePanel({
  p,
  r,
  theory,
}: {
  p: LoopConfig
  r: LoopRun
  theory: ReturnType<typeof loopTheory>
}) {
  const { B: ef_num, A: ef_den, ...t } = theory.t
  return loopResponse(nativeLoop(p), { ...theory, t: { ...t, ef_num, ef_den } }, r.source.params.fs)
}
export function ScanPanel({
  p,
  sar,
  apply,
  noise,
}: {
  p: LoopConfig
  sar: SarConfig
  apply: (p: LoopConfig) => void
  noise: boolean
}) {
  return loopScan(useScanDriver(p, sar, apply), noise)
}

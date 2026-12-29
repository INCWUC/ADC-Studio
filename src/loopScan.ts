import { useMemo } from 'react'
import type { loopGrid } from '../_build/adc-view.mjs'
import { startJob } from './jobs'
import { nativeLoop, uiLoop, type LoopConfig } from './nsLoop'
import type { SarConfig } from './sarCore'

// Both the table and the heatmap own their state in MoonBit. Only messages
// crossing the browser Worker boundary use the saved project's field names.
export function useScanDriver(
  p: LoopConfig,
  sar: SarConfig,
  apply: (p: LoopConfig) => void,
): Parameters<typeof loopGrid>[0] {
  return {
    p: useMemo(() => nativeLoop(p), [p]),
    sar,
    apply: (config) => apply(uiLoop(config)),
    run: (config, mode, append, finish) =>
      startJob(
        { type: 'loop-scan', p: uiLoop(config), sar, mode },
        (m) => {
          if (m.type === 'scan-row')
            append({ trial: m.row.sndr === undefined ? undefined : m.row, error: m.row.error })
          if (m.type === 'done') finish('')
        },
        finish,
      ),
  }
}

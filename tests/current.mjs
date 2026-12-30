import '../scripts/moon.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
fs.mkdirSync('test-results', { recursive: true })
await build({
  stdin: {
    contents:
      "export * from './src/dsp';export * from './src/data';export * from './src/models';export * from './src/cadence';export * from './src/capture';export * from './src/cadenceExamples';export * from './src/measure';export * from './src/figure';export * from './src/diagnostics';export * from './src/workbook';export * from './src/project';export * from './src/density';export * from './src/densityPlot';export * from './src/scope';export * from './src/sarCore';export * from './src/sarFit';export * from './src/sarSwitch';export * from './src/nsLoop';export * from './src/fir';export * from './src/tones';export * from './src/benchmark';export * from './src/mapPlot';export * from './src/survey';export * from './src/literature';export {exportTable as toCSV,csvChunks} from './_build/adc-kernel.mjs';",
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  outfile: 'test-results/math.mjs',
})

export default await import('../test-results/math.mjs')

// Deterministic sampled records and transient waveforms for the offline examples.
import { mkdirSync, writeFileSync } from 'node:fs'
import { build } from 'esbuild'
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './src/cadenceExamples'; export {delayExample,pvtExamples} from './src/measure'",
    resolveDir: process.cwd(),
  },
  write: false,
  bundle: true,
  platform: 'node',
  format: 'esm',
})
const { examples, cadenceSample, delayExample, pvtExamples } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
)
mkdirSync('examples', { recursive: true })
const n = 4096,
  m = 201,
  fs = 1e6
function write(name, header, count, row) {
  const lines = Array.from({ length: count }, (_, i) => row(i).join(','))
  writeFileSync('examples/' + name + '.csv', [header, ...lines].join('\r\n') + '\r\n', 'utf8')
}
write('tone_1MSps_H2_minus80dBc', 'time_s,voltage_V', n, (i) => {
  const x = (2 * Math.PI * m * i) / n
  return [i / fs, 0.95 * Math.sin(x) + 0.000095 * Math.sin(2 * x)]
})
write('ramp_8bit', 'time_us,code', 256 * 64, (i) => [i, Math.floor(i / 64)])
write(
  'bus_10MSps_12bit',
  't_ns,word,' + Array.from({ length: 12 }, (_, i) => 'D' + (11 - i)).join(','),
  n,
  (i) => {
    const code = Math.floor(2048 * (1 + 0.95 * Math.sin((2 * Math.PI * m * i) / n)))
    const word = code.toString(2).padStart(12, '0')
    return [i * 100, word, ...word]
  },
)
for (const { name, fmt } of examples) writeFileSync('examples/' + name, cadenceSample(fmt), 'utf8')
writeFileSync('examples/SAR_EOC_settling.csv', delayExample(), 'utf8')
mkdirSync('examples/PVT', { recursive: true })
for (const file of pvtExamples()) writeFileSync('examples/PVT/' + file.name, await file.text(), 'utf8')
console.log('Created twelve synthetic captures in examples/')

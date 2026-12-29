import '../scripts/moon.mjs'
import { build } from 'esbuild'
import fs from 'node:fs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'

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
const {
  settling,
  getChannel,
  describe,
  extract,
  closedLoopNTF,
  switchTrace,
  centroid,
  cdacStream,
  coherent,
  adcFom,
  histogram,
  staticDNL,
  sar,
  capArray,
  simulate,
  loops,
  simDefault,
  ntfResponse,
  fft,
  defaults,
  parseWaveText,
  parseMat,
  analyze,
  makeDemo,
  winTypes,
} = await import('../test-results/math.mjs')
const approx = (x, y, tol = 1e-6) => assert.ok(Math.abs(x - y) < tol, `${x} != ${y}`)
const n = 8192
const sig = Float64Array.from(
  { length: n },
  (_, i) =>
    0.9 * Math.sin((Math.PI * 2 * 541 * i) / n) + 9e-5 * Math.cos((Math.PI * 2 * 2 * 541 * i) / n) + 0.002,
)
const source = { samples: sig, name: 'known2', params: { ...defaults, n } }
for (const win of winTypes) {
  const a = analyze(source, { ...source.params, win })
  approx(a.peak, 541)
  approx(a.dc, 0.002)
  approx(a.sndr, 80)
  approx(a.thd, -80)
  approx(a.sfdr, 80)
  approx(a.tones[0].db, 20 * Math.log10(0.9))
  approx(a.tones[1].freq, (1082 * defaults.fs) / n)
  assert.equal(a.reason, '')
  console.log(win, 'SNDR', a.sndr, 'SFDR', a.sfdr)
}
const demo = makeDemo()
const ns = makeDemo(1)
console.log('Demos', analyze(demo, demo.params).sndr, analyze(ns, ns.params).sndr)
assert.ok(!analyze(ns, ns.params).reason)
assert.ok(analyze(demo, { ...defaults, osr: 16 }).reason)
assert.ok(analyze({ ...source, samples: new Float64Array(n) }, source.params).reason)
const table = parseWaveText(
  'time,code,b0,b1\r\n' +
    Array.from({ length: 128 }, (_, i) => [i / 10, i % 4, (i >> 1) & 1, i & 1].join(',')).join('\n'),
)
const cfg = {
  index: 1,
  mode: 'unsigned',
  bits: 2,
  msb: true,
  time: 0,
  scale: 1,
  normalizedBy: 1,
  logic: 0.5,
  fs: 10000,
}
function convert(_name, table, params, settings) {
  const info = describe(table, settings)
  return extract(table, info, { ...info.initial, mapping: [], ...params }, settings).source
}
const s = convert('data', table, cfg, defaults)
const s2 = convert('bits', table, { ...cfg, index: 2, mode: 'bits' }, defaults)
assert.equal(s.params.fs, 10)
assert.deepEqual(s.samples, s2.samples)
assert.deepEqual(Array.from(s.samples.slice(0, 4)), [-1, -0.5, 0, 0.5])
assert.throws(() => convert('bad', table, { ...cfg, index: 2, mode: 'bits', bits: 4 }, defaults))
assert.equal(getChannel({ v: new Float64Array([0, 1, 2, 2.5]), kind: 'time' }, 0).fs, null)
const binary = parseWaveText(
  't_ns,code\n' +
    Array.from({ length: 128 }, (_, i) => [i * 100, (i % 4).toString(2).padStart(2, '0')].join(',')).join(
      '\n',
    ),
)
const g = describe(binary, defaults).initial
assert.deepEqual([g.index, g.mode, g.bits], [1, 'binary', 2])
const bitsAndTime = convert('bus', binary, { ...cfg, scale: 1e-9, mode: 'binary' }, defaults)
assert.deepEqual(bitsAndTime.samples, s.samples)
approx(bitsAndTime.params.fs, 1e7)
const settle = settling(1e7, 12, 0.45)
approx(settle.duration * 1e9, 3.75)
approx(Math.exp(-settle.duration / settle.tauMax), 2 ** -13, 1e-12)
approx(Math.PI * 2 * settle.bandwidth * settle.tauMax, 1)
{
  const code = `from scipy.io import savemat
import numpy as np
for i in [0,1]:
 t=np.arange(1000)*1e-7
 x=np.sin(2*np.pi*t*1e6)
 savemat(f'test-results/sample{i}.mat', {'time':t,'out':x,'code':np.arange(1000,dtype=np.uint16),'signal':np.array([t,x]).T},do_compression=bool(i))`
  if (process.env.ADC_MAT_TEST === '1') execFileSync('python', ['-c', code])
  for (let i = 0; i < 2; i++)
    if (fs.existsSync('test-results/sample' + i + '.mat')) {
      const cols = parseMat(fs.readFileSync('test-results/sample' + i + '.mat'))
      assert.equal(cols.length, 5)
      assert.equal(cols[2].v[999], 999)
      approx(cols[1].v[1], Math.sin(2 * Math.PI * 0.1))
      approx(cols[4].v[1], cols[1].v[1])
      approx(getChannel({ ...cols[0], kind: 'time' }, 0).fs, 1e7)
      console.log('MAT ' + (i ? 'compressed' : 'uncompressed') + ' OK')
    }
}
// Closed-loop, static transfer and sizing checks
const f = adcFom(12 * 6.02 + 1.76, 500000, 0.001)
approx(f.bits, 12)
approx(f.walden, 1e6 / 4096)
approx(f.schreier, 12 * 6.02 + 1.76 + 10 * Math.log10(500000 / 0.001))
for (const n of [64, 1024, 65536]) {
  const t = coherent(10e6, n, 1.12e6)
  assert.equal(t.m % 2, 1)
  approx(t.fin * t.time, t.m)
}
for (let b = 4; b <= 12; b++) {
  for (const t of ['binary', 'thermo', 'split']) {
    const c = capArray(b, 1, 0, 0, t, 42)
    approx(c.step, 1 / 2 ** b)
    assert.ok(Math.max(...c.inl.map(Math.abs)) < 1e-9)
    for (const k of [0, 5, 2 ** b - 1]) {
      approx(c.transfer[k], k / 2 ** b)
      assert.equal(sar(b, (k + 0.5) / 2 ** b).at(-1).code, k)
    }
  }
}
const ramp = Float64Array.from({ length: 65536 }, (_, i) => (2 * i) / 65536 - 1)
const counts = histogram(ramp, 10)
assert.equal(Math.max(...staticDNL(counts).inl), 0)
for (const [loop] of loops) {
  const r = simulate({ ...simDefault, loop })
  const a = analyze(r.source, r.source.params)
  console.log(loop, 'SNDR', a.sndr, 'peak', a.peak, 'clip', r.clips)
  assert.equal(r.clips, 0)
  assert.equal(a.peak, r.bin)
  assert.ok(a.sndr > 51 && a.sndr < 110)
}
for (let bits = 4; bits <= 12; bits++) {
  const { rows, cols, grid } = centroid(bits)
  assert.equal(grid.length, 2 ** (bits + 1))
  assert.deepEqual(grid, [...grid].reverse())
  for (let i = 0; i < bits; i++) assert.equal(grid.filter((g) => g === 'B' + i).length, 2 ** (i + 1))
  for (const x of [0, 0.1, 0.123, 0.566, 0.875, 1]) {
    const y = sar(bits, x).at(-1).code
    const m = switchTrace(bits, x, 1.2, 2, true)
    const h = switchTrace(bits, x, 1.2, 2, false)
    assert.equal(m.at(-1).code, y)
    assert.equal(h.at(-1).code, y)
    approx(m.at(-1).vp + m.at(-1).vn, 1.2)
    assert.ok(m.at(-1).work >= -1e-8 && h.at(-1).work >= -1e-8)
  }
  const t = capArray(bits, 2, 0, 0, 'binary', 11).transfer
  const stream = cdacStream(t, bits)
  assert.ok(analyze(stream, stream.params).enob > bits - 0.5)
}
// Identity NTF must exactly match a plain mid-rise quantizer.
const test = closedLoopNTF([1, 0], [1, 0], 8, 16, -3)
assert.equal(test.clipped, 0)
const tone = Math.round((test.source.params.n * 0.1) / 16) * 2 + 1
for (let i = 0; i < 4096; i++) {
  const v = Math.pow(10, -3 / 20) * Math.sin((2 * Math.PI * tone * i) / test.source.params.n)
  const quant = (Math.floor((1 + v) * 128) + 0.5) / 128 - 1
  approx(test.source.samples[i], quant)
}
const ideal = ntfResponse([{ re: 1, im: 0 }], [{ re: 0, im: 0 }], 16, 8)
const ratio = 2 / 16 - (2 / Math.PI) * Math.sin(Math.PI / 16)
approx(ideal.noise, (Math.sqrt(ratio / 12) * 2) / 256, 1e-10)
console.log('All numerical checks passed')

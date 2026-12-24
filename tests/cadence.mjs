import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import {
  parseWaveText,
  describe,
  extract,
  defaults,
  analyze,
  cadenceSample,
  examples,
  fft,
  coherent,
  winTypes,
  valid,
  readWave,
} from '../test-results/math.mjs'
import { File } from 'node:buffer'
function result(table, params = {}) {
  const info = describe(table, defaults)
  return extract(table, info, { ...info.initial, ...params }, defaults)
}
function capture(text, settings = {}, fmt = 'auto') {
  return result(parseWaveText(text, fmt), settings)
}
const approx = (x, y, err = 1e-9) => assert.ok(Math.abs(x - y) <= err, x + ' != ' + y)
const rows = (n, fn, sep = ',') => Array.from({ length: n }, (_, i) => fn(i).join(sep)).join('\n')
const archives = {}
for (const { name, fmt } of examples) {
  const input = readFileSync('examples/' + name, 'utf8')
  assert.equal(input, cadenceSample(fmt))
  const table = parseWaveText(input, 'auto', name)
  archives[fmt] = table
  const { source, preview } = result(table)
  const a = analyze(source, source.params)
  assert.equal(table.format, fmt)
  assert.equal(source.samples.length, 1024)
  assert.equal(a.peak, 83)
  approx(source.params.fs, 1e7, 1e-6)
  assert.equal(preview.points.length, 13)
  assert.equal(a.reason, '')
  assert.ok(preview.trace.value.length > 13)
  if (fmt === 'vcsv') {
    assert.ok(preview.trace.step)
    assert.ok(preview.trace.time[1] < preview.points[1].t)
  }
  if (fmt === 'viva') {
    const trace = preview.trace
    assert.ok(!trace.step)
    for (const p of preview.points) approx(trace.value[trace.time.indexOf(p.t)], p.raw, 1e-12)
  }
  const selected = await readWave(new File([input], name), fmt, () => {})
  assert.deepEqual(result(selected).source.samples, source.samples)
  const bom = Buffer.from('\ufeff' + input, 'utf16le')
  assert.deepEqual(
    result(await readWave(new File([bom], name), 'auto', () => {})).source.samples,
    source.samples,
  )
  if (fmt === 'viva') {
    approx(a.thd, -80, 1e-6)
    approx(a.sndr, 80, 1e-6)
    assert.equal(source.capture.settings.mode, 'diff')
  } else approx(a.sndr, 73.83333, 0.0001)
  console.log(name, 'Fs', source.params.fs, 'SNDR', a.sndr.toFixed(6))
}
const expected = result(archives.spectre).source
const logic = result(archives.vcsv).source
assert.deepEqual(logic.samples, expected.samples)
for (let i = 0; i < logic.times.length; i++) approx(logic.times[i], expected.times[i], 1e-18)
assert.throws(() => parseWaveText(cadenceSample('vcsv'), 'viva'), /VCSV/)
assert.throws(() => parseWaveText(cadenceSample('viva'), 'spectre'), /ViVA/)
assert.throws(() => parseWaveText(cadenceSample('spectre'), 'vcsv'), /VCSV/)
assert.throws(() => parseWaveText('frequency (Hz),gain\n' + rows(128, (i) => [i + 1, 0])), /频率/)
assert.throws(() => parseWaveText('time,Vout\n' + rows(128, (i) => (i === 80 ? [i] : [i, 0]))), /第 82 行/)
await assert.rejects(
  () => readWave(new File([Buffer.from([0, 0, 0])], 'foo.tran'), 'auto', () => {}),
  /PSFXL/,
)
console.log('3 export formats, VCSV bit reconstruction, UTF-16, malformed inputs OK')
// Corner cases in real exports: quoted names, a legacy VCSV separator,
// independent durations, and an initial unknown state in a logic bus.
const vcsv =
  ';Version, 1, 0\n;net1,; net2\n;X, Y,;X, Y\n;Re, Re,;Re, Re\n;time, V,;time, V\n;s, V,;s, V\n' +
  rows(1024, (i) => [i / 1e6, Math.cos(0.1 * i), i < 900 ? i / 1e6 : '', i < 900 ? Math.cos(0.11 * i) : ''])
const pair = parseWaveText(vcsv)
assert.deepEqual(
  pair.cols.map((x) => x.v.length),
  [1024, 1024, 900, 900],
)
approx(result(pair, { index: 3 }).source.params.fs, 1e6, 1e-6)
const bus =
  ';Version, 1, 0\n;/DOUT<7:0>\n;X, Y\n;Re, LogicBus\n;time, LogicBus\n;s, yunit\n' +
  rows(130, (i) => [i / 1e7, i < 2 ? 'xxxxxxxx' : ((i - 2) * 2).toString(2).padStart(8, '0')])
assert.throws(() => capture(bus), /X\/Z/)
const busData = capture(bus, { skip: 2 }).source
approx(busData.times[0], 2e-7, 1e-18)
assert.equal(busData.bits, 8)
assert.equal(busData.samples[0], -1)
assert.equal(busData.samples[127], 0.984375)
const sharedXY =
  '"/voutp X (ns)","/voutp Y (mV)","/voutn Y (mV)"\n' + rows(128, (i) => [i * 100, i + 250, 250])
for (const format of ['auto', 'viva']) {
  const shared = parseWaveText(sharedXY, format)
  assert.equal(shared.format, 'viva')
  const result1 = result(shared)
  assert.equal(result1.source.capture.settings.mode, 'diff')
  approx(result1.source.params.fs, 1e7, 1e-6)
  approx(result1.source.samples[100], 0.1)
}
const diffCSV =
  '"v(\"\"X1.n,1\"\") X","v(\"\"X1.n,1\"\") Y",Vn X,Vn Y\n' +
  rows(600, (i) => [i / 1e6, (3 * i) / 1e6, (i + 0.25) / 1e6, (i + 0.25) / 1e6])
const diffTable = parseWaveText(diffCSV)
assert.equal(diffTable.format, 'viva')
assert.throws(() => result(diffTable, { mode: 'diff', minus: 3 }), /X 列时间点不同/)
const diff = result(diffTable, {
  mode: 'diff',
  minus: 3,
  sampling: 'grid',
  fs: 1e6,
  startSec: 1e-6,
  endSec: 513e-6,
}).source
assert.equal(diff.samples.length, 513)
for (let i = 0; i < diff.samples.length; i++) approx(diff.samples[i], (2 * (i + 1)) / 1e6, 1e-16)
const ragged =
  ' ;Version, 1, 0\n;clk;out\n;X, Y;X, Y\n;Re, Logic;Re, Re\n;time, Logic;time, V\n;ns, yunit;ns, V\n' +
  rows(513, (i) => [i * 5, i % 2, i < 385 ? i * 7 : '', i < 385 ? i * 0.007 : ''])
const edge = capture(ragged, {
  sampling: 'edge',
  clock: 1,
  index: 3,
  mode: 'volt',
  threshold: 0.5,
  phaseSec: 2e-9,
  skip: 3,
  stride: 2,
}).source
approx(edge.params.fs, 5e7, 1e-5)
approx(edge.times[0], 67e-9, 1e-18)
approx(edge.samples[0], 0.067)
const down = capture(ragged, {
  sampling: 'edge',
  clock: 1,
  index: 3,
  mode: 'volt',
  threshold: 0.5,
  falling: true,
  phaseSec: -1e-9,
}).source
approx(down.times[0], 9e-9, 1e-18)
const badClk = ragged.replace('105,1,', '105,0,')
assert.throws(
  () => capture(badClk, { sampling: 'edge', clock: 1, index: 3, mode: 'volt', threshold: 0.5 }),
  /漏沿/,
)
assert.throws(
  () => capture(ragged, { sampling: 'edge', clock: 1, index: 3, mode: 'volt', threshold: 1.2 }),
  /时钟边沿/,
)
const repeat = 'time_ns,/out\n' + rows(512, (i) => [Math.floor(i / 2) * 100, i])
assert.throws(() => capture(repeat), /重复/)
const hold = capture(repeat, { mode: 'unsigned', bits: 9, sampling: 'grid', fs: 1e7 }).source
assert.equal(hold.samples.length, 256)
assert.equal(hold.samples[0], 1 / 256 - 1)
assert.equal(hold.samples[255], 511 / 256 - 1)
assert.throws(() => capture(repeat.replace('200,4', '-50,4')), /回跳/)
console.log('Ragged X/Y, logic unknowns, interpolation, duplicates, missed edges and offsets OK')

// Export units and multiple representations for the same bus.
for (const separator of [',', ';', '\t']) {
  const quote = separator === ',' ? '"' : ''
  const text =
    '\ufeff# Generated for ADC Studio\n' +
    quote +
    'Time (ns)' +
    quote +
    separator +
    quote +
    'out (mV)' +
    quote +
    '\r\n' +
    rows(128, (i) => [i * 20, 50 + i], separator)
  const { source } = capture(text)
  approx(source.params.fs, 50e6, 1e-5)
  approx(source.samples[10], 0.06)
}
for (const text of [
  'time output\n' + rows(128, (i) => [i * 2 + 'n', 50 + i + 'm'], '    '),
  'time_ns,vout (mV)\n' + rows(128, (i) => [i * 2 + 'ns', 50 + i + 'mV']),
  'time,vout\nns,mV\n' + rows(128, (i) => [i * 2, 50 + i]),
  'time,vout\n' + rows(128, (i) => [i * 2 + 'D-9', 50e-3 + i / 1000]),
  'Time [us],vout [V]\n' + rows(128, (i) => [i * 0.002, 50e-3 + i / 1000]),
  'Time [µs],vout [mV]\n' + rows(128, (i) => [i * 0.002, 50 + i]),
  'time(s),Vout\n' + rows(128, (i) => [i * 2e-9, 50e-3 + i / 1000]),
]) {
  const s = capture(text).source
  approx(s.params.fs, 5e8, 1e-3)
  approx(s.samples[10], 0.06)
}
const data =
  't_ns,DOUT<7:0>,binary,hex,packed,signed\n' +
  rows(256, (i) => [
    100 * i,
    i,
    i.toString(2).padStart(8, '0'),
    i.toString(16).padStart(2, '0'),
    "8'h" + i.toString(16),
    i >= 128 ? i - 256 : i,
  ])
const signed = Array.from({ length: 256 }, (_, i) => (i >= 128 ? i - 256 : i) / 128)
for (const [index, mode] of [
  [1, 'unsigned'],
  [2, 'binary'],
  [3, 'hex'],
  [4, 'hex'],
  [5, 'signed'],
]) {
  const { source } = capture(data, { bits: 8, mode, index, twos: true })
  assert.deepEqual(Array.from(source.samples), signed)
}
assert.throws(() => capture(data, { bits: 4, mode: 'unsigned', index: 1 }), /超出/)
const autoWave = capture(rows(128, (i) => [i * 1e-5, i / 130])).source
approx(autoWave.params.fs, 1e5, 1e-5)
assert.equal(autoWave.samples[5], 5 / 130)
assert.equal(capture(rows(128, (i) => [i / 130])).source.samples[5], 5 / 130)
console.log('Engineering suffixes, separators, code widths, signed words and headerless input OK')
// Last positive bin in an odd-length transform has no positive neighbour.
{
  const n = 255,
    k = 127
  const samples = Float64Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * i * k) / n))
  const a = analyze({ samples }, { ...defaults, n })
  assert.equal(a.peak, k)
  assert.equal(a.tones[0].bin, k)
  assert.ok(Number.isFinite(a.tones[0].freq))
  assert.ok(a.reason)
}
// Check arbitrary FFT lengths against an independent direct complex DFT.
for (const n of [64, 65, 99, 100, 127, 256, 509]) {
  const re = Float64Array.from(
    { length: n },
    (_, i) => Math.sin((2 * Math.PI * 14.73 * i) / n) + 0.15 * Math.cos((2 * Math.PI * 5 * i) / n),
  )
  const im = Float64Array.from({ length: n }, (_, i) => 0.49 * Math.cos((2 * Math.PI * 11.88 * i) / n))
  const x = re.slice(),
    y = im.slice()
  fft(x, y)
  for (let k = 0; k < n; k++) {
    let a = 0,
      b = 0
    for (let i = 0; i < n; i++) {
      const phase = (-2 * Math.PI * i * k) / n
      a += re[i] * Math.cos(phase) - im[i] * Math.sin(phase)
      b += re[i] * Math.sin(phase) + im[i] * Math.cos(phase)
    }
    approx(x[k], a, 1e-8)
    approx(y[k], b, 1e-8)
  }
}
for (const n of [99, 100, 1000, 1001, 8192]) {
  const gcd = (a, b) => (b ? gcd(b, a % b) : a)
  const { neighbors, m } = coherent(1e6, n, 0.276e6)
  assert.equal(gcd(m, n), 1)
  assert.equal(neighbors.length, 5)
  for (const k of neighbors) assert.equal(gcd(k, n), 1)
  const fs = 1e6,
    frames = 3
  const signal = Float64Array.from({ length: n * frames }, (_, i) => {
    const x = (2 * Math.PI * 16 * i) / n
    return 0.2 + 0.8 * Math.sin(x) + 0.00008 * Math.cos(2 * x)
  })
  for (const win of winTypes) {
    const a = analyze({ samples: signal }, { ...defaults, n, fs, frames, nh: 3, win })
    approx(a.sndr, 80, 1e-5)
    approx(a.thd, -80, 1e-5)
    approx(a.tones[0].freq, (16 * fs) / n, 1e-5)
    approx(a.tones[0].db, 20 * Math.log10(0.8), 1e-7)
    approx(
      a.power.reduce((acc, v) => acc + v),
      0.8 ** 2 + 0.00008 ** 2,
      1e-7,
    )
    assert.equal(a.spurs[0].bin, 32)
  }
}
{
  const n = 99
  const samples = Float64Array.from(
    { length: n },
    (_, i) => 0.8 * Math.sin((2 * Math.PI * 11 * i) / n) + 0.00008 * Math.cos((4 * Math.PI * 11 * i) / n),
  )
  const a = analyze({ samples }, { ...defaults, n, win: 'BH7', nh: 3 })
  assert.ok(a.tones[1].overlap)
  assert.ok(!Number.isFinite(a.thd) && !Number.isFinite(a.snr))
}
{
  const n = 16384,
    fs = 20e6,
    frames = 4
  const s = Float64Array.from({ length: n * frames }, (_, i) => {
    const x = (2 * Math.PI * 201.327 * i) / n
    return 0.123 + 0.8 * Math.sin(x) + 0.000008 * Math.sin(2 * x)
  })
  const a = analyze({ samples: s }, { ...defaults, n, fs, frames, win: 'BH7' })
  approx(a.tones[0].freq / a.df, 201.327, 1e-6)
  approx(a.thd, -100, 1e-4)
  approx(a.sndr, 100, 0.0001)
  assert.ok(valid({ samples: s }, { ...defaults, n, frames: 5 }))
}
{
  const n = 8192,
    fs = 8.192e6,
    df = fs / n
  const x = Float64Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n
    return (
      0.25 * Math.sin(69 * t) +
      0.2 * Math.sin(127 * t) +
      0.6 * Math.sin(3001 * t) +
      0.00001 * Math.sin(2 * 69 * t)
    )
  })
  const p = { ...defaults, n, fs, osr: 8, win: 'Rectangular' }
  assert.ok(analyze({ samples: x }, p).reason)
  const a = analyze({ samples: x }, { ...p, search: 'band' })
  assert.equal(a.peak, 69)
  assert.equal(a.spurs[0].bin, 127)
  approx(a.sfdr, 20 * Math.log10(0.25 / 0.2), 1e-6)
  approx(a.snr, 20 * Math.log10(0.25 / 0.2), 1e-6)
  approx(a.thd, 20 * Math.log10(0.00001 / 0.25), 1e-6)
  assert.equal(analyze({ samples: x }, { ...p, search: 'manual', fin: 127 * df }).peak, 127)
  assert.equal(analyze({ samples: x }, { ...p, search: 'band', dcBins: 80 }).peak, 127)
  assert.ok(valid({ samples: x }, { ...p, search: 'manual', fin: fs }))
  const af = analyze({ samples: x }, { ...p, search: 'band', win: 'Hann' })
  approx(af.density, af.floor - 10 * Math.log10(1.5 * df), 1e-9)
  const avg = analyze(
    { samples: Float64Array.from([...x, ...x.map((z) => z / 2)]) },
    { ...p, search: 'band', frames: 2 },
  )
  approx(avg.power[69], (0.25 ** 2 + 0.125 ** 2) / 2)
}
console.log(
  'Independent DFT, arbitrary N, noncoherent BH7, weighted averaging, manual and band peak search OK',
)

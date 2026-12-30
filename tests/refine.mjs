import assert from 'node:assert/strict'
import { deflateSync } from 'node:zlib'
import { encode, decode, verifyZlib } from '../scripts/codec.mjs'
import {
  analyze,
  defaults,
  winTypes,
  offsetCode,
  outputLane,
  histogram,
  simulateLoop,
  defaultLoop,
  defaultSar,
  loopBin,
  oversampling,
  lengths,
  widthFor,
  resolvedTone,
  toneStatus,
  issues,
  summarize,
  grade,
  capturedRate,
  parseWaveText,
  describe,
  extract,
  examples,
  cadenceSample,
  encodeProject,
  decodeProject,
  defaultDensity,
  hz,
  metric,
} from '../test-results/math.mjs'

assert.equal(metric(-1e-10, 3), '0.000')
assert.equal(metric(-0.0006, 3), '-0.001')
assert.equal(metric(NaN), '—')

const near = (a, b, epsilon = 1e-9) => assert.ok(Object.is(a, b) || Math.abs(a - b) < epsilon, a + ' != ' + b)
for (let i = 0; i <= 257; i++) {
  const data = Uint8Array.from({ length: i }, (_, n) => (n * 137 + 11 * i) % 256)
  const text = encode(data)
  assert.doesNotMatch(text, /[<>&\s]/)
  assert.deepEqual(decode(text, data.length), data)
  assert.throws(() => decode(text + 'x', data.length))
}
const plain = Uint8Array.from({ length: 8192 }, (_, i) => i & 255)
const block = deflateSync(plain)
verifyZlib(block, plain)
block[block.length - 2] ^= 1
assert.throws(() => verifyZlib(block, plain))
assert.throws(() => decode('<!', 1))
assert.throws(() => decode('~~', 1))
assert.throws(() => decode('!é', 1))
console.log('Bundle packing, every tail length, HTML safety and damage detection OK')

for (const bits of [1, 2, 8, 12, 16, 24, 32]) {
  const M = 2 ** bits
  for (const k of [0, 1, M / 2, M - 2, M - 1]) {
    for (const half of [0, 0.5]) assert.equal(offsetCode(((k + half) * 2) / M - 1, bits), k)
  }
  assert.equal(offsetCode(1, bits), M - 1)
  assert.equal(offsetCode(-1.1, bits), 0)
}
const sim = simulateLoop(defaultLoop(), defaultSar())
const out = outputLane(sim.source, 16e6)
const expected = sim.dac.map((v) => v - 0.5)
assert.deepEqual(out.v, expected)
const counts = new Float64Array(256)
for (const code of expected) counts[code]++
assert.deepEqual(histogram(sim.source.samples, 8), counts)
for (const n of lengths)
  for (const osr of oversampling)
    for (const win of winTypes) {
      const r = widthFor(win),
        end = n / (2 * osr),
        k = loopBin({ n, osr, bin: 0, win })
      assert.ok(k % 2 === 1 && k > r && k + r <= end)
      assert.equal(loopBin({ n, osr, bin: 5, win }), 5)
      if (end === 16 && win === 'BH7') continue
      assert.ok(
        2 * k - r > k + r && 3 * k - r > end && (2 * k - r > end || 2 * k + r <= end),
        [win, n, osr, k].join('/'),
      )
    }
console.log('Full NS-SAR output and histogram, 1–32 bit codes and all automatic loop bins OK')

function harmonic(k, osr = 1, nh = 3) {
  const n = 1280,
    params = { ...defaults, n, osr, nh }
  const samples = Float64Array.from(
    { length: n },
    (_, i) =>
      0.8 * Math.sin((2 * Math.PI * i * k) / n) +
      0.001 * Math.sin((4 * Math.PI * i * k) / n) +
      0.0001 * Math.cos((2 * Math.PI * i * 47) / n),
  )
  return analyze({ samples, name: 'test', params }, params)
}
const collision = harmonic(256)
assert.ok(!collision.reason && collision.tones.slice(1).every((t) => t.overlap && !resolvedTone(t)))
near(collision.sndr, 10 * Math.log10(0.8 ** 2 / (1e-6 + 1e-8)))
assert.equal(collision.spurs[0].order, 0)
assert.ok([collision.snr, collision.thd, collision.noiseDb, collision.integratedRms].every(Number.isNaN))
const edge = harmonic(160, 2)
assert.equal(toneStatus(edge.tones[1]), '跨带宽边界')
assert.ok(Number.isFinite(edge.sndr) && isNaN(edge.thd) && isNaN(edge.snr))
const inside = harmonic(159, 2)
near(inside.thd, 20 * Math.log10(0.001 / 0.8))
const outside = harmonic(161, 2)
assert.ok(outside.tones[1].edge && !outside.tones[1].inside && isNaN(outside.snr))
const clear = harmonic(162, 2)
assert.ok(Number.isFinite(clear.snr) && !clear.tones[1].edge)
const fatal = harmonic(320)
assert.match(fatal.reason, /无法分离/)
assert.ok(fatal.tones[0].overlap && fatal.tones[2].overlap)
assert.ok([fatal.sndr, fatal.sfdr, fatal.snr, fatal.thd, fatal.enob].every(Number.isNaN))
assert.ok(harmonic(255.999, 1, 5).tones[4].overlap)
assert.equal(hz(1e6 - 1e-9), '1 MHz')
console.log('Two-way harmonic folding, DC, in-band clipping and F1 collisions OK')

function record(n, win, frames = 4) {
  const start = 17,
    fs = n * 2000,
    params = { ...defaults, fs, win, n, start, frames }
  const samples = Float64Array.from({ length: n * frames + start + 2 }, (_, i) => {
    const j = Math.floor((i - start) / n),
      t = (2 * Math.PI * (i - start)) / n
    if (j === 4) return 0.25
    return (
      (0.5 + 0.05 * (j % 4)) * Math.sin(t * (j === 2 ? 99 : 97)) +
      (j === 2 ? 0.002 : 0.00002) * Math.sin(t * 73) +
      0.015
    )
  })
  const times = Float64Array.from(samples, (_, i) => 1e-3 + i / fs)
  return { samples, times, params, name: 'record.csv' }
}
for (const win of winTypes)
  for (const n of [1001, 1024, 1280]) {
    const s = record(n, win, 5),
      p = s.params
    const a = analyze(s, p)
    assert.equal(a.segments.length, 5)
    assert.equal(a.stability.incomplete, 1)
    assert.equal(a.stability.worst, 2)
    near(a.stability.freq, 2, 2e-6)
    assert.ok(a.stability.level > 1 && a.stability.sndr > 30)
    assert.match(issues(a).join(' '), /分段检查/)
    assert.equal(grade({ result: summarize(a) }, { sndr: 1, sfdr: 1, enob: 0 }), '需复核')
    const sum = new Float64Array(a.power.length)
    for (const r of a.segments) {
      const first = p.start + r.index * n
      const one = analyze(s, { ...p, start: first, frames: 1 })
      assert.equal(one.segments.length, 0)
      assert.equal(r.start, first)
      assert.equal(r.time, s.times[first])
      assert.equal(r.endTime, s.times[first + n - 1])
      assert.equal(r.reason, one.reason)
      near(r.sndr, one.sndr)
      near(r.dc, one.dc)
      if (!r.reason) {
        near(r.level, one.tones[0].db)
        near(r.freq, one.tones[0].freq)
      }
      for (let i = 0; i < sum.length; i++) sum[i] += one.power[i] / 5
    }
    for (let i = 0; i < sum.length; i++) near(a.power[i], sum[i], 1e-14)
  }
const clean = { sndr: 80, sfdr: 85, enob: 13 }
const limits = { sndr: 65, sfdr: 75, enob: 10.5 }
assert.equal(grade({ result: clean }, limits), '达标')
for (const k of Object.keys(limits)) {
  assert.equal(grade({ result: { ...clean, [k]: NaN } }, limits), '需复核')
  assert.equal(grade({ result: { ...clean, [k]: limits[k] - 1 } }, limits), '未达标')
}
const many = record(1024, 'Hann', 128)
const segments = analyze(many, many.params).segments
assert.equal(segments.length, 128)
assert.ok(
  segments.every((row) => Object.values(row).every((x) => typeof x === 'number' || typeof x === 'string')),
)
const blank = record(1024, 'Hann')
blank.samples.fill(0)
const invalid = analyze(blank, blank.params)
assert.equal(invalid.stability.worst, undefined)
assert.equal(invalid.stability.incomplete, 4)
assert.ok(!Number.isFinite(invalid.signalHz) && invalid.tones.every((t) => t.empty && !resolvedTone(t)))
const alt = record(1024, 'Rectangular')
alt.samples = alt.samples.map((_, i) => (i % 2 ? 1 : -1))
const nyquist = analyze(alt, { ...alt.params, nh: 2 })
assert.match(nyquist.reason, /边界/)
assert.ok(!resolvedTone(nyquist.tones[0]) && isNaN(nyquist.sndr))
console.log('15 frame analyses vs individual FFTs, linear averages, drift, invalid and 128 frames OK')
function open(text, change = {}) {
  const data = parseWaveText(text, 'auto')
  const info = describe(data, defaults)
  return extract(data, info, { ...info.initial, ...change }, defaults)
}
for (const { fmt } of examples) {
  const extraction = open(cadenceSample(fmt))
  const { source, preview } = extraction
  const n = source.samples.length
  assert.equal(preview.start, 0)
  for (const position of [17, n, 0, 463, Infinity, -1]) {
    const d = extraction.previewAt(position)
    assert.equal(d.start, Math.max(0, Math.min(position, n - 13)))
    for (const [i, row] of d.points.entries()) {
      const j = d.start + i
      assert.equal(row.t, source.times[j])
      assert.equal(row.v, source.samples[j])
      assert.ok(d.trace.left <= row.t && row.t <= d.trace.right)
      if (source.bits) assert.equal(row.raw, offsetCode(row.v, source.bits))
      if (d.meta.clock)
        assert.ok(d.trace.events.some((edge) => Math.abs(edge + d.meta.settings.phaseSec - row.t) < 1e-15))
      if (!source.bits) near(row.raw, d.trace.value[d.trace.time.indexOf(row.t)], 1e-12)
    }
  }
}
const csv = (n, fn, header = 'time_s,/VOUT') =>
  [header, ...Array.from({ length: n }, (_, i) => fn(i).join(','))].join('\n')
const clipped = open(csv(2048, (i) => [i / 1e6, i === 977 ? 1.5 : 0.7 * Math.sin(i * 0.3)]))
assert.equal(clipped.preview.flags[0].index, 977)
assert.equal(clipped.previewAt(971).points[6].raw, 1.5)
const twos = open(
  csv(512, (i) => [i / 1e6, i % 256], 'time_s,DOUT<7:0>'),
  { mode: 'unsigned', twos: true, bits: 8 },
)
assert.equal(twos.previewAt(252).points[3].raw, -1)
assert.equal(twos.previewAt(252).points[4].raw, 0)
const clock = open(
  csv(
    1536,
    (i) => [(i + (Math.floor(i / 4) === 270 ? 0.15 : 0) * 1) / 4e6, Math.sin(i * 0.3), i % 4 < 2 ? 0 : 1],
    'time_s,/VOUT,/EOC',
  ),
  { sampling: 'edge', clock: 2, threshold: 0.5 },
)
assert.ok(clock.preview.flags.some((x) => x.title === '最大周期偏差' && x.index >= 269 && x.index <= 271))
console.log(
  'Random-access preview across three Cadence encodings, clipping, two’s complement and clock jitter OK',
)

const s = record(1024, 'Hann')
s.samples = Float64Array.from({ length: 270400 }, (_, i) => Math.sin(i * 0.007))
s.times = Float64Array.from(s.samples, (_, i) => i / s.params.fs)
s.initialParams = { ...s.params, start: 0, frames: 1 }
s.alias = '基准'
s.params = { ...s.params, fs: s.params.fs * 1.5 }
const snapshot = {
  sources: [s, { ...s, alias: '副本' }],
  active: 0,
  page: 'fft',
  tools: {},
  options: defaultDensity,
}
const file = encodeProject(snapshot)
const restored = await decodeProject(file)
const a = restored.sources[0]
assert.deepEqual(a, s)
assert.equal(a.samples, restored.sources[1].samples)
assert.equal(a.times, restored.sources[1].times)
near(capturedRate(a), s.initialParams.fs, 1e-7)
assert.match(issues(analyze(a, a.params)).join(' '), /频率轴已手动修改/)
for (const patch of [
  { initialParams: { ...s.params, n: 0 } },
  { bits: 0 },
  { alias: {} },
  { name: [] },
  { example: 1 },
  { demo: 'yes' },
  { times: new Float64Array(90) },
]) {
  const src = { ...record(128, 'Hann'), ...patch }
  await assert.rejects(decodeProject(encodeProject({ ...snapshot, sources: [src] })))
}
// Rewrite just the small JSON header. Leave the multi-megabyte payload
// as a Blob slice so the malformed-descriptor cases need no extra copy.
async function withManifest(file, edit) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  const view = new DataView(head.buffer)
  const begin = 12 + view.getUint32(8, true)
  const manifest = JSON.parse(await file.slice(12, begin).text())
  edit(manifest.sources)
  const replacement = new TextEncoder().encode(JSON.stringify(manifest))
  view.setUint32(8, replacement.length, true)
  return new Blob([head, replacement, file.slice(begin)])
}
for (const patch of [
  { size: '8' },
  { size: 7 },
  { offset: '0' },
  { offset: -1 },
  { sum: null },
  { sum: '0' },
  { sum: 0.5 },
  { adcBlock: 'file', name: 3 },
  { adcBlock: 'file', name: 'x'.repeat(1025) },
  { adcBlock: 'other' },
]) {
  const changed = await withManifest(file, ([first]) => Object.assign(first.samples, patch))
  await assert.rejects(decodeProject(changed), /工程内容无效/)
}
for (const index of [0.5, '0', -1, 4294967296, 2]) {
  const changed = await withManifest(file, ([, second]) => {
    second.samples.index = index
  })
  await assert.rejects(decodeProject(changed), /工程内容无效/)
}
const untagged = await withManifest(file, ([first]) => {
  delete first.samples.sum
})
assert.deepEqual((await decodeProject(untagged)).sources[0].samples, s.samples)

const damaged = new Uint8Array(await file.arrayBuffer())
damaged[12 + new DataView(damaged.buffer).getUint32(8, true) + 2000] ^= 1
await assert.rejects(decodeProject(new Blob([damaged])), /校验失败/)
await assert.rejects(decodeProject(file.slice(0, -1)))
console.log('Chunked project restore, settings vs acquisition, shared arrays and invalid metadata OK')

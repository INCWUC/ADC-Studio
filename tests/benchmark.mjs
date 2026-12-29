import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  analyze,
  makeDemo,
  defaultDensity,
  encodeProject,
  decodeProject,
  benchmarkRows,
  designError,
  difference,
  distribution,
  factors,
  neighbors,
  performanceOf,
  proximity,
  spectrumPoint,
  scales,
  tick,
  axes,
} from '../test-results/math.mjs'

const data = JSON.parse(readFileSync('data/survey.json', 'utf8')).map((p, index) => ({ ...p, index }))
const close = (v, w) => assert.ok(Math.abs(v - w) < 1e-10 * Math.max(1, Math.abs(w)), v + ' vs ' + w)
const src = makeDemo(1)
const a = analyze(src, src.params)
const spectral = spectrumPoint(a)
assert.equal(spectral.source, 'demo')
assert.equal(spectral.fs, a.p.fs)
assert.equal(spectral.bw, a.p.fs / (2 * a.p.osr))
assert.equal(spectral.power, null)
assert.equal(spectral.sndr, a.sndr)
assert.equal(spectral.fin, a.signalHz)
assert.ok(!JSON.stringify(spectral).includes(src.name))
assert.deepEqual(performanceOf(spectral), { sndr: a.sndr, power: null, schreier: null, walden: null })
const sample = analyze(src, { ...src.params, fs: 8e6, osr: 4 })
assert.equal(spectrumPoint(sample).bw, 1e6)
const design = { name: 'ADC 设计 A', source: 'manual', fs: 10e6, bw: 1e6, sndr: 74, power: 0.001, fin: null }
assert.equal(designError(design), '')
for (const edge of [
  { fs: 0 },
  { bw: 0 },
  { bw: 5000001 },
  { power: 0 },
  { power: -1 },
  { power: NaN },
  { sndr: Infinity },
  { name: ' ' },
  { name: 'x'.repeat(33) },
])
  assert.ok(designError({ ...design, ...edge }))
const metrics = performanceOf(design)
close(metrics.walden, 1e12 / (2e6 * 2 ** ((74 - 1.76) / 6.02)))
close(metrics.schreier, 164)
assert.equal(difference(74, 73.5, 'sndr'), '+0.50 dB')
assert.equal(difference(1, 2, 'power'), '0.5 ×')
assert.equal(difference(null, 14, 'walden'), '—')
assert.deepEqual(distribution([{ power: 1 }, { power: 3 }, { power: null }, { power: 0 }], 'power'), {
  count: 2,
  median: 2,
})
assert.deepEqual(distribution([{ sndr: 0 }, { sndr: -2 }, { sndr: 55 }, { sndr: NaN }], 'sndr'), {
  count: 3,
  median: 0,
})
assert.deepEqual(distribution([], 'schreier'), { count: 0, median: null })
// Independent linear limits plus an independent log-distance ordering.
for (const f of factors) {
  const eligible = data.filter(
    (p) => p.fs >= design.fs / f && p.fs <= design.fs * f && p.bw >= design.bw / f && p.bw <= design.bw * f,
  )
  const result = neighbors(data, design, f)
  assert.deepEqual(
    result.map((p) => p.index).sort((a, b) => a - b),
    eligible.map((p) => p.index),
  )
  let last = -1
  for (const p of result) {
    const distance = Math.max(Math.abs(Math.log(p.bw / design.bw)), Math.abs(Math.log(p.fs / design.fs)))
    assert.ok(distance >= last - 1e-12)
    close(Math.exp(distance), proximity(p, design).worst)
    last = distance
  }
}
const samples = [
  [5e6, 2e6],
  [20e6, 1e6],
  [20e6, 2e6],
  [10e6, 1e6],
  [10e6, 499999],
  [20e6 + 1, 1e6],
]
assert.deepEqual(
  neighbors(
    samples.map(([fs, bw], index) => ({ fs, bw, index })),
    design,
    2,
  ).map((p) => p.index),
  [3, 1, 0, 2],
)
const peers = neighbors(data, design, 2)
const report = benchmarkRows(design, peers, 2)
assert.equal(report.length, 2 + peers.length)
assert.ok(report.every((row) => row.length === report[0].length))
for (let i = 0; i < peers.length; i++) {
  const p = peers[i],
    record = report[i + 2]
  assert.equal(record[1], p.title)
  assert.equal(record[16], p.sndr === null ? null : 74 - p.sndr)
  assert.equal(record[17], p.power === null ? null : 0.001 / p.power)
  assert.equal(record[18], p.walden === null ? null : metrics.walden / p.walden)
  assert.equal(record[19], p.schreier === null ? null : metrics.schreier - p.schreier)
}
console.log(
  'Benchmark: manual 10 MS/s, 1 MHz, 74 dB, 1 mW',
  peers.length,
  'peers,',
  distribution(peers, 'sndr'),
  metrics,
)

// A local view keeps all of the actual matches including the two boundaries.
const bench = { design, factor: 2, view: 'zoom' }
for (const axis of axes)
  for (const xKey of ['fs', 'bw']) {
    const g = scales(axis, xKey, 330, 280, bench)
    close(g.marker.cx, (g.L + g.R) / 2)
    const visible = new Set(g.dots.map((dot) => dot.p.index))
    for (const p of peers) if (p[axis] !== null) assert.ok(visible.has(p.index))
    for (const dot of g.dots) assert.ok(dot.cx >= g.L && dot.cx <= g.R && dot.cy >= g.T && dot.cy <= g.B)
    const out = scales(axis, xKey, 940, 340, {
      design: { ...design, fs: 2e12, bw: 1e12, power: 1e-10, sndr: 155 },
      view: 'near',
      factor: 2,
    })
    assert.ok(out.marker.cy <= out.B && out.marker.cy >= out.T && out.marker.cx <= out.R)
  }
assert.equal(scales('power', 'fs', 840, 360, { ...bench, design: spectral }).marker, null)
assert.equal(tick(1e12), '1 T')
const tools = {
  'map-benchmark': bench,
  'map-types': ['SAR', 'Pipeline'],
  'map-all-types': true,
  'map-sort': 'nearest',
  'map-y': 'power',
  'map-x': 'fs',
  'map-query': '放大',
  'map-year': 2020,
  'map-venue': 'VLSI',
  'map-ranges': { fs: { min: '1', max: '10', unit: 2 }, bw: { min: '', max: '', unit: 1 } },
}
const session = { page: 'map', active: 0, options: defaultDensity, sources: [src], tools }
const blob = encodeProject(session)
assert.deepEqual((await decodeProject(blob)).tools, tools)
assert.ok(blob.size < 3000)
for (const entry of [
  { 'map-benchmark': { ...bench, factor: 0 } },
  { 'map-benchmark': { ...bench, design: { ...design, power: -1 } } },
  { 'map-benchmark': { ...bench, design: { ...design, fs: '10e6' } } },
  { 'map-year': 2019.5 },
  { 'map-x': 'invalid' },
  { 'map-y': 'snr' },
  { 'map-types': ['bad'] },
  { 'map-ranges': null },
  { 'map-venue': 'other' },
  { 'map-all-types': {} },
  { 'map-benchmark': null },
]) {
  await assert.rejects(decodeProject(encodeProject({ ...session, tools: { ...tools, ...entry } })))
}
await assert.rejects(decodeProject(encodeProject({ ...session, compact: true })))
console.log('All factor bounds, missing values, four metrics, graph coordinates and project validation OK')

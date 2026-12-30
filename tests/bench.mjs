import assert from 'node:assert/strict'
import fs from 'node:fs'
import {
  defaultDensity,
  density,
  exampleCounts,
  measureCodes,
  densityPlot,
  vectorSVG,
  defaults,
  parseWaveText,
  describe,
  extract,
  delayExample,
  scopeChannels,
  observedMargins,
  envelope,
  laneValue,
  outputLane,
  lowerIndex,
  encodeProject,
  decodeProject,
  runJob,
  makeDemo,
} from '../test-results/math.mjs'
function near(a, b, t = 1e-9) {
  assert.ok(Math.abs(a - b) < t, a + ' vs ' + b)
}
const o = { ...defaultDensity, bits: 8, known: true, peak: 1 }
const counts = new Float64Array(256).fill(200)
let r = density(counts, o)
near(r.dPeak, 0)
near(r.iPeak, 0)
near(r.offset, 0)
near(r.gain, 0)
assert.equal(r.status, '达标')
counts[17] = 0
counts[19] = 400
r = density(counts, o)
assert.deepEqual(r.suspect, [17])
near(r.dnl[17], -1)
near(r.dnl[19], 1)
near(r.inl[18], -1)
assert.equal(r.status, '未达标')
r = density(
  counts.map((x) => x / 100),
  o,
)
assert.equal(r.status, '需复核')
assert.equal(r.suspect.length, 0)
counts[0] = 0
r = density(counts, o)
assert.ok(!r.full && isNaN(r.gain) && isNaN(r.offset))
const single = new Float64Array(256)
single[8] = 100
r = density(single, o)
assert.ok(isNaN(r.dPeak) && !r.suspect.length)
const dc = density(new Float64Array([0, 1, 1, 0]), { ...o, mode: 'dc', bits: 2 })
near(dc.mean, 1.5)
near(dc.sigma, 0.5)
near(dc.lsb, 0.5)
assert.ok(isNaN(dc.dPeak))
for (const mode of ['sine', 'ramp']) {
  const opts = { ...o, mode, peak: 1.04 }
  for (const fit of ['best', 'end']) {
    const test = { ...opts, fit }
    const ideal = new Float64Array(256)
    let last = 0
    for (let i = 0; i < 256; i++) {
      const a = ((i + 1) / 128 - 1) / 1.04
      const sum = i === 255 ? 1 : mode === 'sine' ? Math.acos(-a) / Math.PI : (1 + a) / 2
      ideal[i] = (sum - last) * 1e8
      last = sum
    }
    const perfect = density(ideal, test)
    near(perfect.dPeak, 0)
    near(perfect.iPeak, 0)
    near(perfect.offset, 0)
    near(perfect.gain, 0)
    r = density(exampleCounts(test), test)
    near(r.offset, 0.57, 0.02)
    near(r.gain, 0.55, 0.04)
    if (fit === 'best') {
      near(
        r.inl.slice(1).reduce((s, x) => s + x),
        0,
        1e-7,
      )
      near(
        r.inl.slice(1).reduce((s, x, i) => s + x * i, 0),
        0,
        1e-6,
      )
    } else {
      near(r.inl[1], 0)
      near(r.inl[255], 0)
    }
    const svg = vectorSVG(densityPlot([r], 'inl', false, true).drawing)
    assert.ok(!/NaN|Infinity/.test(svg))
  }
}
const file = new File([delayExample()], 'scope.csv')
const data = parseWaveText(await file.text(), 'auto', file.name)
const info = describe(data, defaults)
const settings = { ...info.initial, phaseSec: 50e-9 }
const src = extract(data, info, settings, defaults).source
src.localFile = file
const raw = scopeChannels(data, info, settings)
const out = outputLane(src, src.params.fs)
assert.equal(raw.length, 2)
near(laneValue(out, 60e-9), 2048)
near(laneValue(raw[1], 60e-9), 2048)
near(observedMargins(raw, src.times[0])[0] * 1e9, 38)
assert.equal(lowerIndex(out, src.times[300], true), 301)
const pulse = { ...out, t: undefined, v: new Float64Array(200000), scale: 1 }
pulse.v[80033] = 1
assert.ok(envelope(pulse, 0, 199999, 320).includes(80033))
const snapshot = {
  sources: [src, makeDemo()],
  active: 0,
  page: 'wave',
  range: [2, 50],
  options: o,
  tools: { 'scope-base': 16 },
}
const project = encodeProject(snapshot)
const restored = await decodeProject(project)
assert.deepEqual(restored.sources[0].samples, src.samples)
assert.deepEqual(restored.sources[0].times, src.times)
assert.equal(await restored.sources[0].localFile.text(), await file.text())
assert.deepEqual(restored.options, o)
assert.deepEqual(restored.range, [2, 50])
await assert.rejects(decodeProject(project.slice(0, -1)))
await assert.rejects(decodeProject(new Blob(['123456789012345'])))
await assert.rejects(decodeProject(encodeProject({ ...snapshot, options: { ...o, bits: 60 } })))
// Invalid metadata must be rejected before materializing payload contents.
for (const change of [
  { active: 1e10 },
  { range: [2, 2] },
  { range: [0.5, 24] },
  { range: [0, src.samples.length + 1] },
  { tools: { 'scope-base': '16' } },
  { tools: { 'scope-marks': 0 } },
  { tools: { 'scope-dark': 'false' } },
  { tools: { 'paper-dpi': 96 } },
  { tools: { 'paper-colors': ['#123456', 'not-a-color'] } },
  { tools: { 'pvt-traces': [0] } },
  { tools: { 'pvt-mode': 'unsupported' } },
  {
    tools: { 'sar-align-options': { clk: 0, vp: 1, vn: 2, bit: -1, skip: 0, level: 0.5, delay: 1, fall: 0 } },
  },
  { tools: { 'root-bits': 4.5 } },
  { tools: { 'root-osr': 3 } },
  { tools: { 'ntf-level': 0 } },
  {
    tools: {
      'map-ranges': { fs: { unit: 2, min: '', max: '', custom: -1 }, bw: { unit: 2, min: '', max: '' } },
    },
  },
  { sources: [{ ...src, capture: { ...src.capture, settings: { ...settings, stride: '1' } } }] },
  { sources: [{ ...src, params: { ...src.params, fs: String(src.params.fs) } }] },
  { sources: [{ ...src, params: { ...src.params, frames: '1' } }] },
]) {
  await assert.rejects(decodeProject(encodeProject({ ...snapshot, ...change })), /工程内容无效/)
}
const compatible = { ...snapshot, tools: { 'paper-colors': [null, '#803126'], 'paper-dpi': 300 } }
assert.deepEqual((await decodeProject(encodeProject(compatible))).tools, compatible.tools)
const plan = { params: src.params, capture: src.capture }
const tpl = encodeProject({ sources: [], template: plan, options: o, page: 'wave', tools: {}, active: -1 })
assert.ok(tpl.size < 5000)
assert.ok(!(await tpl.text()).includes('scope.csv'))
const saved = await decodeProject(tpl)
const replaced = new File(
  [
    (await file.text())
      .split('\n')
      .map((row) => row.split(',').reverse().join(','))
      .join('\n'),
  ],
  'new.csv',
)
let loaded
await runJob({ type: 'replace', file: replaced, plan: saved.template }, (m) => (loaded = m.source))
assert.deepEqual(loaded.samples, src.samples)
await assert.rejects(
  runJob(
    { type: 'replace', plan, file: new File([(await file.text()).replace('EOC', 'incorrect')], 'bad.csv') },
    () => {},
  ),
)
const ramp = fs.readFileSync('examples/ramp_8bit.csv', 'utf8')
const d = parseWaveText(ramp),
  inf = describe(d, defaults)
const x = extract(d, inf, { ...inf.initial, mode: 'unsigned', bits: 8 }, defaults).source.samples
near(measureCodes(x, o).dPeak, 0)
console.log(
  'Ramp, sine, DC, code coverage, fit, raw timing, narrow pulses, project roundtrip and template checks passed',
)

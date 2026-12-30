import assert from 'node:assert/strict'
import {
  matchRecord,
  oversampling,
  defaultLoop,
  defaultSar,
  simulateLoop,
  analyze,
  loopTheory,
  loopPower,
  loopArray,
  loopTransfer,
  measureLoop,
  scanPoints,
  architectures,
  runExperiment,
  checkLoop,
  checkDesign,
  replay,
  ktc,
  makeDemo,
  encodeProject,
  decodeProject,
  defaultDensity,
  convertSar,
  closedLoopNTF,
  decimate,
  firDefault,
  firResponse,
  halfband,
  filterRecord,
  twoTone,
  measureTones,
  toneDefault,
  defaults,
  winTypes,
  amp,
  normal,
} from '../test-results/math.mjs'
const near = (x, y, t = 1e-9) =>
  assert.ok(Number.isFinite(x) && Math.abs(x - y) <= t, x + ' vs ' + y + ' (tol ' + t + ')')
const sar = defaultSar()
const unshaped = { ...defaultLoop(), n: 8192, loop: 'SAR', noise: 0 }
const plain = simulateLoop(unshaped, sar)
for (let j = 0; j < unshaped.n; j++) {
  const x = plain.input[j]
  near(plain.ef[j] + plain.ci[j], 0)
  const code = Math.floor(x + 1e-10)
  near(plain.dac[j], code + 0.5)
  near(plain.source.samples[j], (code + 0.5) / 128 - 1)
}
const reference = defaultLoop()
for (const [loop] of architectures) {
  const p = {
    ...reference,
    loop,
    gain: 0.94,
    ciGain: 0.87,
    leak: 0.04,
    noise: 0.12,
    sampleNoise: 0.03,
    jitter: 6,
  }
  const run = simulateLoop(p, sar),
    a = loopArray(p, sar)
  assert.equal(run.clips + run.limited + run.rail, 0)
  assert.ok(analyze(run.source, run.source.params).sndr > 45)
  const t = loopTransfer(p)
  const convolve = (b, x, i) => b.reduce((s, v, k) => s + v * x[i - k], 0)
  const outputError = run.dac.map((v, i) => v - run.input[i])
  // Test the linear NTF identity on the actual nonlinear, noisy decision path
  // without using the state update equations from the simulator.
  for (let j = 4; j < p.n; j++) {
    near(convolve(t.denominator, outputError, j), -convolve(t.numerator, run.residue, j), 2e-10)
    near(run.stored[j], run.residue[j] - run.ci[j], 1e-10)
  }
  for (const j of [0, 18, 510, p.n - 1]) {
    const rows = replay(p, a, run, j)
    assert.equal(
      rows.reduce((n, r, k) => n + (r.decision << k), 0),
      run.masks[j],
    )
    near(rows.at(-1).dac + 0.5, run.dac[j])
    assert.ok(rows.every((r) => r.margin >= -1e-10 === !!r.decision))
    assert.notEqual(rows[0].noise, rows[1].noise)
  }
}
console.log('Nine architectures: NTF convolution identity, per-decision noise and sample replay OK')
for (const order of [1, 2, 3]) {
  const p = { ...reference, gain: 1, leak: 0, loop: 'EF' + order }
  const t = loopTheory(p, p.bits)
  near(t.peak, 2 ** order)
  for (const f of [0, 0.005, 0.28, 0.5]) near(loopPower(t.t, f), (2 * Math.sin(Math.PI * f)) ** (2 * order))
  if (order === 1)
    near(t.noise, Math.sqrt((2 / p.osr - (2 / Math.PI) * Math.sin(Math.PI / p.osr)) / 12), 1e-9)
}
const custom = { ...reference, loop: 'Custom', noise: 0, win: 'Rectangular', bin: 205 }
const ntf = loopTransfer(custom)
const original = closedLoopNTF(ntf.denominator, ntf.numerator, custom.bits, custom.osr, custom.level)
const restored = simulateLoop(custom, sar)
assert.deepEqual(restored.source.samples, original.source.samples)
const p = {
  ...reference,
  shared: true,
  loop: 'Hybrid',
  thermal: true,
  sampleNoise: 0.05,
  jitter: 1.5,
  resNoise: 0.02,
}
const real = {
  ...sar,
  fit: 'manual',
  sections: 2,
  top: 0.1,
  bridgePar: 0.02,
  offset: 0.025,
  tau: 0.18,
  centered: true,
  correction: { weights: sar.weights.map((v, i) => v + (i ? 0 : 0.125)), bias: 0.3 },
}
const r = simulateLoop(p, real),
  a = loopArray(p, real)
near(ktc(p, a), (Math.sqrt((1.380649e-23 * 300.15) / 1e-12) * 1024) / 1.2)
assert.equal(r.source.params.fs, 10e6)
const calibrated = simulateLoop({ ...p, output: 'calibrated' }, real)
assert.notDeepEqual(calibrated.source.samples, r.source.samples)
for (const name of ['masks', 'residue', 'ci', 'ef', 'stored', 'dac', 'input'])
  assert.deepEqual(calibrated[name], r[name])
const rounded = simulateLoop({ ...p, output: 'calibrated', quantized: true }, real)
assert.equal(rounded.source.bits, real.bits)
assert.equal(calibrated.source.bits, undefined)
assert.deepEqual(rounded.residue, calibrated.residue)
assert.notDeepEqual(rounded.source.samples, calibrated.source.samples)
const noError = loopArray({ ...p, omit: ['sigma', 'trim', 'tau', 'par', 'offset'] }, real)
assert.ok(noError.actual.every((v, i) => Math.abs(v - real.weights[i]) < 1e-9))
assert.equal(noError.decay, 0)
assert.notEqual(real.sigma, 0)
assert.notEqual(real.trim[0], 0)
const exact = simulateLoop({ ...p, output: 'physical' }, real)
for (let i = 0; i < p.n; i++) near(exact.source.samples[i], (2 * r.dac[i]) / a.M - 1)
const binary = simulateLoop({ ...p, loop: 'SAR', noise: 0 }, real)
for (let j = 0; j < p.n; j++) assert.equal(binary.masks[j], convertSar(a, binary.input[j]).mask)
assert.deepEqual(
  runExperiment(p, real, 'sar').reference.samples,
  simulateLoop({ ...p, loop: 'SAR' }, real).source.samples,
)
assert.throws(() => simulateLoop({ ...p, output: 'calibrated' }, sar), /校准/)
assert.throws(() => simulateLoop({ ...p, loop: 'CIFF2', gain: 2, leak: 0.2 }, real), /单位圆/)
assert.throws(() => simulateLoop({ ...p, loop: 'EF3', level: 3, noise: 0, leak: 0, gain: 1.4 }, real), /中止/)
const bounded = simulateLoop({ ...p, loop: 'EF3', limit: 0.1, level: 2 }, real)
assert.ok(bounded.limited > 0 && bounded.clips > 0 && bounded.peak <= 0.1)
assert.ok(measureLoop({ name: 'forced', p: { ...p, limit: 0.1 } }, real).error)
assert.ok(measureLoop({ name: 'timing', p }, { ...real, fs: 500 }).error)
for (const bad of [
  { bin: 2 },
  { osr: 1 },
  { n: 1e9 },
  { noise: -1 },
  { shared: 1 },
  { output: 'calibrated' },
  { quantized: true },
  { loop: 'invalid' },
  { win: '' },
  { temperature: -280 },
  { design: { zeros: [], poles: [] } },
])
  assert.throws(() => checkLoop({ ...reference, ...bad }))
assert.throws(() => checkDesign({ zeros: [{ re: 0, im: 1 }], poles: [{ re: 0, im: 0 }] }))
for (const [mode, count] of [
  ['architecture', 9],
  ['grid', 99],
  ['level', 16],
  ['gain', 17],
  ['osr', 7],
  ['ablation', 12],
  ['repeat', 32],
])
  assert.equal(scanPoints(p, mode).length, count)
console.log(
  'NTF handoff, shared SAR, thermal noise, calibration isolation, saturation and parameter guards OK',
)

const series = Float64Array.from({ length: 5120 }, (_, k) => Math.cos(0.1 * k) + Math.sin(0.43 * k))
for (const taps of [31, 63, 127, 255]) {
  const b = halfband(taps),
    half = (taps - 1) / 2
  near(
    b.reduce((u, v) => u + v, 0),
    1,
    5e-15,
  )
  assert.deepEqual(b, b.slice().reverse())
  near(b[half], 0.5)
  for (let k = 1; k < taps; k += 2) if (k !== half) near(b[k], 0)
  for (const cyclic of [false, true])
    for (const factor of [2, 4, 8, 16]) {
      const plan = { ...firDefault, factor, cyclic, taps }
      const data = decimate(series, plan)
      let input = series
      for (let m = 1; m < factor; m *= 2) {
        const result = []
        for (let j = cyclic ? 0 : half; j < input.length - (cyclic ? 0 : half); j += 2) {
          let sum = 0
          for (let l = 0; l < taps; l++) sum += b[l] * input[(j - l + half + input.length) % input.length]
          result.push(sum)
        }
        input = result
      }
      assert.equal(data.samples.length, input.length)
      data.samples.forEach((v, i) => near(v, input[i], 1e-12))
      assert.equal(data.first, cyclic ? 0 : half * (factor - 1))
    }
}
const plan = { ...firDefault, factor: 16 }
const response = firResponse(plan)
assert.ok(response.rejection < -110 && response.ripple < 0.00001)
assert.throws(() => decimate(series, { ...plan, factor: 128 }), /64/)
assert.throws(() => decimate(series.slice(13), { ...plan, cyclic: true }), /整除/)
const data = simulateLoop(reference, sar)
const testRecord = (x) => {
  const source = { ...data.source, ...x }
  return matchRecord(data, analyze(source, source.params))
}
const base = testRecord({})
assert.equal(base.source.samples, data.source.samples)
assert.equal(base.p.search, 'band')
assert.equal(base.p.fin, undefined)
for (const index of [-1, reference.n, 0.5, NaN]) {
  assert.throws(() => replay(reference, loopArray(reference, sar), data, index), /索引/)
}
near(base.sndr, analyze(data.source, data.source.params).sndr, 1e-8)
assert.throws(
  () => testRecord({ params: { ...data.source.params, fs: data.source.params.fs * 1.001 } }),
  /采样频率不一致/,
)
assert.throws(
  () =>
    testRecord({ params: { ...data.source.params, n: 4096 }, samples: data.source.samples.slice(0, 4096) }),
  /剩余样本不足/,
)
assert.throws(
  () =>
    testRecord({
      times: Float64Array.from(
        { length: reference.n },
        (_, i) => (i + (i === 109 ? 0.01 : 0)) / reference.fs,
      ),
    }),
  /等间隔/,
)
assert.throws(
  () => testRecord({ samples: simulateLoop({ ...reference, bin: 97 }, sar).source.samples }),
  /主峰/,
)
for (const win of winTypes)
  for (const osr of oversampling) {
    const x = simulateLoop({ ...reference, win, osr, n: 4096 }, sar).source
    const result = analyze(x, x.params)
    if (win === 'BH7' && osr === 128) assert.match(result.reason, /噪声频点不足/)
    else assert.ok(Number.isFinite(result.sndr), [osr, win, result.reason].join(' '))
  }
const filtered = filterRecord({
  p: plan,
  x: data.source.samples,
  fs: 16e6,
  start: 1e-6,
  name: 'test.csv',
  win: 'Hann',
  fin: data.fin,
  nh: 5,
})
assert.deepEqual(filtered.counts, [8129, 4002, 1938, 906])
near(filtered.a.source.times[0], 1e-6 + 945 / 16e6)
near(filtered.a.p.fs, 1e6)
near(filtered.a.sndr, 99.08, 0.03)
const blocker = decimate(
  Float64Array.from({ length: 32768 }, (_, i) => Math.sin(2 * Math.PI * i * 0.18)),
  plan,
)
assert.ok(blocker.samples.every((x) => Math.abs(x) < 2e-6))
console.log(
  '32 FIR cases vs full convolution, DC normalization, passband, blocker, latency and edge validation OK',
)

const two = twoTone()
for (const win of winTypes) {
  const a = analyze(two, { ...two.params, win })
  const measured = measureTones(a, toneDefault)
  near(measured.imd2, -87, 0.003)
  near(measured.imd3, -78, 0.003)
  near(measured.sfdr, 78, 0.003)
  near(measured.freq[0], 1001e3, 0.01)
  near(measured.freq[1], 1123e3, 0.01)
  const limited = measureTones(a, { ...toneDefault, band: 'custom', low: 850e3, high: 1300e3 })
  near(limited.imd3, -78, 0.003)
  assert.ok(Number.isNaN(limited.imd2))
}
const signals = (freqs, extra = []) => {
  const noise = normal(416),
    n = 8192
  const s = {
    name: 'coherent',
    params: { ...defaults, n, fs: n },
    samples: Float64Array.from(
      { length: n },
      (_, i) =>
        freqs.reduce((s, f) => s + Math.sin((2 * Math.PI * i * f) / n) * 0.1, noise() * 1e-8) +
        extra.reduce((s, [f, db]) => s + Math.cos((2 * Math.PI * i * f) / n) * amp(db), 0),
    ),
  }
  return analyze(s, s.params)
}
const single = signals([1777], [[111, -5]])
const clean = measureTones(signals([1001, 1123]), toneDefault)
assert.ok(Number.isNaN(clean.imd3) && Number.isNaN(clean.imd2))
assert.ok(
  clean.products.some((v) => v.status === '接近背景' && v.power > 0 && v.margin < 6 && Number.isNaN(v.dbc)),
)
assert.ok(clean.sndr > 100)
const limited = measureTones(single, { ...toneDefault, count: 1, band: 'custom', low: 1500, high: 1900 })
near(limited.freq[0], 1777, 0.0001)
const aliased = signals(
  [2401, 3489],
  [
    [2 * 3489 - 2401, -90],
    [2 * 2401 - 3489, -90],
  ],
)
const folded = measureTones(aliased, toneDefault)
assert.equal(folded.products[3].bin, 8192 - (2 * 3489 - 2401))
near(folded.imd3, -70, 0.002)
const collision = signals([501, 1002])
const line = measureTones(collision, toneDefault)
assert.ok(line.products.some((v) => v.status === '重叠'))
assert.ok(Number.isNaN(line.imd3))
const crowd = signals([771, 887, 1003, 1177, 1321, 1543, 1729, 1831])
const multi = measureTones(crowd, { ...toneDefault, count: 8 })
assert.equal(multi.freq.length, 8)
assert.equal(multi.products.filter((v) => v.kind === '三音').length, 224)
near(dbpLocal(multi.total), -10.9691, 0.001)
function dbpLocal(v) {
  return 10 * Math.log10(v)
}
assert.throws(() => measureTones(single, { ...toneDefault, auto: false, frequencies: [100, 101] }), /重叠/)
assert.throws(() => measureTones(single, { ...toneDefault, band: 'custom', low: 31, high: 30 }), /积分范围/)
assert.throws(() => measureTones(signals([101]), toneDefault), /候选/)
console.log('Five windows, folded IM3, bandpass, two/eight carriers and overlapping-product guards OK')

const s = makeDemo(1)
const snapshot = {
  sources: [s],
  active: 0,
  options: defaultDensity,
  page: 'ns',
  tools: { 'ns-design': p, 'sar-lab': real, 'tone-plan': toneDefault, 'fir-plan': plan, roots: p.design },
}
const compact = encodeProject(snapshot)
assert.ok(compact.size < 4000)
const back = await decodeProject(compact)
assert.deepEqual(s, back.sources[0])
assert.deepEqual(back.tools, snapshot.tools)
for (const src of [makeDemo(0), makeDemo(1), makeDemo(2), twoTone()]) {
  const copy = { ...snapshot, sources: [{ ...src, samples: src.samples.slice() }] }
  const saved = encodeProject(copy)
  assert.ok(saved.size < 4000)
  assert.deepEqual((await decodeProject(saved)).sources[0], src)
  copy.sources[0].samples[src.samples.length - 1] += 1e-10
  assert.ok(encodeProject(copy).size > src.samples.byteLength)
  const external = { ...src, example: false, demo: false }
  assert.ok(encodeProject({ ...snapshot, sources: [external] }).size > src.samples.byteLength)
}
const same = new File(['A'.repeat(20000)], 'copy.csv')
const small = { ...snapshot, tools: { 'sar-training': same, 'sar-validation': same } }
const reuse = encodeProject(small)
assert.ok(reuse.size < 22000)
const loaded = await decodeProject(reuse)
assert.equal(loaded.tools['sar-training'], loaded.tools['sar-validation'])
const distinct = {
  ...small,
  tools: { ...small.tools, 'sar-validation': new File(['B'.repeat(20000)], 'copy.csv') },
}
assert.ok(encodeProject(distinct).size > 40000)
s.samples[0] += 1e-6
const changed = encodeProject(snapshot)
assert.ok(changed.size > s.samples.byteLength)
assert.deepEqual((await decodeProject(changed)).sources[0].samples, s.samples)
const old = new Blob(['ADCP04\r\n', changed.slice(8)])
assert.deepEqual((await decodeProject(old)).sources[0].samples, s.samples)
for (const [k, v] of [
  ['ns-design', { ...p, warm: 1e9 }],
  ['tone-plan', { ...toneDefault, count: 1e6 }],
  ['fir-plan', { ...plan, factor: 42 }],
  ['roots', { zeros: [{}] }],
  ['roots', { zeros: [{ re: '1', im: 0 }], poles: [{ re: 0, im: 0 }] }],
  ['ns-design', { ...p, thermal: 'false' }],
  ['ns-design', { ...p, omit: [null] }],
  ['ns-design', { ...p, omit: ['tau', 'tau'] }],
  ['ns-design', { ...p, design: null }],
  ['sar-lab', { ...defaultSar(), pattern: [null] }],
  ['sar-lab', { ...defaultSar(), correction: { bias: '0', weights: [] } }],
  ['fir-plan', { ...plan, taps: '127' }],
  ['fir-plan', { ...plan, cyclic: 1 }],
  ['tone-plan', { ...toneDefault, frequencies: [null] }],
  ['tone-plan', { ...toneDefault, low: '0' }],
])
  await assert.rejects(decodeProject(encodeProject({ ...snapshot, tools: { [k]: v } })))
console.log(
  'Project compact size',
  compact.size,
  'bytes. Shared file blocks, changed demos, old projects and malformed settings OK',
)

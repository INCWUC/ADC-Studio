import { unzipSync } from 'fflate'
import { matSamples } from './mat-samples.mjs'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { reference, baseline } from './reference.mjs'
import * as now from '../test-results/math.mjs'

const old = await reference()
const results = {}
function same(group, a, b, abs = 0, rel = 0) {
  const r = (results[group] ??= {
    absoluteTolerance: abs,
    relativeTolerance: rel,
    maxAbsoluteError: 0,
    values: 0,
    otherValues: 0,
    nonfinite: 0,
  })
  if (r.absoluteTolerance !== abs || r.relativeTolerance !== rel)
    throw Error('Different tolerances in one group: ' + group)
  if (typeof a === 'number' && typeof b === 'number') {
    r.values++
    if (!Number.isFinite(a)) r.nonfinite++
    if (Object.is(a, b)) return
    assert.ok(Number.isFinite(a) && Number.isFinite(b), group + ' mismatched nonfinite ' + a + ' / ' + b)
    const d = Math.abs(a - b)
    assert.ok(d <= abs + rel * Math.abs(a), group + ' ' + a + ' / ' + b)
    r.maxAbsoluteError = Math.max(r.maxAbsoluteError, d)
  } else if (ArrayBuffer.isView(a) || Array.isArray(a)) {
    assert.equal(b?.length, a.length, group + ' length')
    for (let j = 0; j < a.length; j++) same(group, a[j], b[j], abs, rel)
  } else if (a && typeof a === 'object') {
    assert.deepEqual(Object.keys(b).sort(), Object.keys(a).sort(), group + ' fields')
    for (const key of Object.keys(a)) same(group, a[key], b[key], abs, rel)
  } else {
    r.otherValues++
    assert.deepEqual(b, a, group)
  }
}
for (const bits of [1, 2, 8, 12, 16, 24, 32]) {
  for (const x of [-2, -1, -0.5, -1e-15, 0, 1e-15, 0.5, 1, 2])
    same('offset codes', old.offsetCode(x, bits), now.offsetCode(x, bits))
}
for (const n of [1, 13, 64, 257, 10001, 65536, 65537, 131071]) {
  const re = Float64Array.from({ length: n }, (_, i) => Math.cos(i * 0.073) + Math.sin(i * 0.041) / 5)
  const im = Float64Array.from(re, (v) => v / 3)
  const x = re.slice(),
    y = im.slice()
  old.fft(re, im)
  now.fft(x, y)
  same('complex FFT', re, x, 1e-9, 1e-12)
  same('complex FFT', im, y, 1e-9, 1e-12)
}
// Independently check scalar measurements, masks and every spectral bin.
// The digital input is shared; neither side reads the other's intermediate data.
for (const win of old.winTypes)
  for (const n of [64, 127, 4096, 10001]) {
    for (const [bin, frames, osr, search] of [
      [0, 1, 1, 'all'],
      [3, 2, 1, 'all'],
      [9.33, 3, 1, 'manual'],
      [19, 1, 2, 'band'],
      [n / 4, 1, 1, 'all'],
      [n * 0.487, 1, 1, 'all'],
    ]) {
      const fs = 10e6
      const p = { ...old.defaults, fs, win, n, frames, osr, search, fin: (fs * bin) / n, start: 3 }
      const r = old.normal(71)
      const s = {
        name: 'parity',
        params: p,
        samples: Float64Array.from({ length: n * frames + 3 }, (_, i) =>
          bin === 0
            ? 0.65
            : 0.7 * Math.sin((i * bin * 2 * Math.PI) / n) +
              0.0005 * Math.cos((i * bin * 4 * Math.PI) / n) +
              0.0002 * r(),
        ),
      }
      const prev = old.analyze(s, p),
        cur = now.analyze(s, p)
      assert.deepEqual(Object.keys(cur).sort(), Object.keys(prev).sort(), 'all applied FFT fields')
      assert.equal(cur.source, s, 'source identity')
      assert.equal(cur.p, p, 'active parameter identity')
      assert.equal(cur.x.buffer, s.samples.buffer, 'shared waveform backing memory')
      assert.equal(cur.x.byteOffset, s.samples.byteOffset + p.start * Float64Array.BYTES_PER_ELEMENT)
      assert.equal(cur.x.length, n * frames)
      same('Diagnostic evidence', old.diagnose(prev), now.diagnose(cur))
      same('Analysis warnings', old.issues(prev), now.issues(cur))
      for (const [k, expected] of Object.entries(prev)) {
        if (['source', 'x', 'p'].includes(k)) continue
        if (k === 'power') same('power bins', expected, cur[k], 1e-14, 1e-12)
        else if (k === 'spectrum') same('spectrum dB', expected, cur[k], 1e-7, 1e-12)
        else if (['tones', 'spurs', 'segments', 'stability'].includes(k))
          same('tone and frame data', expected, cur[k], 1e-8, 1e-12)
        else same('dynamic metrics', expected, cur[k], 1e-9, 1e-12)
      }
    }
  }
for (const mode of [0, 1, 2]) same('demo1 samples', old.makeDemo(mode).samples, now.makeDemo(mode).samples)
for (const bits of [2, 6, 10, 16])
  for (const mode of ['dc', 'ramp', 'sine'])
    for (const fit of ['end', 'best']) {
      const o = { ...old.defaultDensity, bits, mode, fit, known: true }
      const a = old.exampleCounts(o),
        b = now.exampleCounts(o)
      same('histograms', a, b)
      if (bits === 6) {
        a[3] = b[3] = 0
        a[0] = b[0] = 0
      }
      const prev = old.density(a, o),
        cur = now.density(b, o)
      for (const key of Object.keys(prev))
        if (key !== 'grade') same('static linearity', prev[key], cur[key], 1e-10, 1e-12)
      for (const n of [-1, 0, 1, NaN]) assert.equal(prev.grade(n, 1), cur.grade(n, 1))
    }
for (const factor of [2, 4, 8, 16, 32, 64, 128])
  for (const taps of [31, 63, 127, 255])
    for (const cyclic of [true, false]) {
      const p = { factor, taps, cyclic, pass: 0.8 }
      const input = old.makeDemo(1).samples.subarray(0, 65536)
      same('FIR outputs', old.decimate(input, p), now.decimate(input, p), 1e-13, 1e-12)
      if (!cyclic) same('FIR response', old.firResponse(p), now.firResponse(p), 1e-9, 1e-12)
    }
// Include the time base, spectral search policy, exported filename and
// shared source/parameter objects, not only the numerical filter taps.
for (const cyclic of [true, false]) {
  const p = { factor: 4, taps: 31, cyclic, pass: 0.5 }
  const x = old.makeDemo().samples.subarray(0, 4096)
  const fs = 4096
  for (const [fin, name] of [
    [1, 'DAC.v2.csv'],
    [256, '子目录.v1/波形'],
    [NaN, 'noextension.'],
    [17, '样本.vcsv'],
  ]) {
    const input = { x, p, fs, fin, name, start: -1, win: 'Hann', nh: 5 }
    const expected = old.filterRecord(input)
    const actual = now.filterRecord(input)
    assert.equal(actual.a.p, actual.a.source.params)
    assert.equal(actual.a.x.buffer, actual.a.source.samples.buffer)
    same('filtered records', expected, actual, 1e-9, 1e-12)
  }
  for (const options of [{ fs: 0.001 }, { start: 1e20 }, { p: { ...p, factor: 0 } }, { x: x.slice(0, 17) }]) {
    const input = { x, p, fs, fin: 17, name: 'file.csv', start: 0, win: 'Hann', nh: 5, ...options }
    let message
    assert.throws(
      () => old.filterRecord(input),
      (e) => Boolean((message = e.message)),
    )
    assert.throws(() => now.filterRecord(input), { message })
  }
}
const dual = old.twoTone()
same('dual demo', dual, now.twoTone())
for (const win of old.winTypes)
  for (const auto of [true, false]) {
    const p = { ...dual.params, win }
    const opts = { ...old.toneDefault, auto, frequencies: [1001000, 1123000] }
    same(
      'intermodulation',
      old.measureTones(old.analyze(dual, p), opts),
      now.measureTones(now.analyze(dual, p), opts),
      1e-8,
      1e-12,
    )
  }
for (const file of readdirSync('examples', { recursive: true }).filter((f) => /\.v?csv$/i.test(f))) {
  const text = readFileSync('examples/' + file, 'utf8')
  const left = old.parseWaveText(text, 'auto', file)
  const right = now.parseWaveText(text, 'auto', file)
  same('Bundled channel suggestions', old.describe(left, old.defaults), now.describe(right, now.defaults))
  assert.equal(left.format, right.format, file)
  assert.equal(left.rows, right.rows, file)
  assert.deepEqual(right.notices, left.notices)
  assert.equal(left.cols.length, right.cols.length)
  for (const [i, c] of left.cols.entries()) {
    for (const k of [
      'v',
      'name',
      'kind',
      'clockOf',
      'scale',
      'unit',
      'binary',
      'binaryWidth',
      'packedWidth',
      'implicit',
      'hex',
    ])
      same('parsed fields', c[k], right.cols[i][k])
  }
}
for (const { name } of now.examples) {
  const text = readFileSync('examples/' + name, 'utf8')
  function measure(api) {
    const raw = api.parseWaveText(text, 'auto', name)
    const info = api.describe(raw, api.defaults)
    const capture = api.extract(raw, info, info.initial, api.defaults)
    return { source: capture.source, preview: [0, 101, 880].map((i) => capture.previewAt(i)) }
  }
  same('Cadence records', measure(old), measure(now), 1e-13, 1e-13)
}
same('SAR defaults', old.defaultSar(), now.defaultSar())
for (const bits of [4, 8, 10, 14])
  for (const extra of [0, 2, 4])
    for (const sections of [1, 2, 3]) {
      const init = old.defaultSar()
      const c = {
        ...init,
        ...old.replaceWeights(bits, old.presetWeights(bits, extra)),
        sections,
        centered: extra === 2,
        top: 0.3,
        bridgePar: 0.12,
        offset: 0.21,
      }
      const a = old.buildSar(c),
        b = now.buildSar(c)
      same('CDAC', a, b, 1e-12, 1e-12)
      same('transfer curves', old.transferSar(a), now.transferSar(b), 1e-9, 1e-12)
      same('timing budgets', old.redundancy(a), now.redundancy(b), 1e-10, 1e-12)
      for (let i = 0; i < 32; i++) {
        const x = ((i + 0.5) * a.M) / 32
        const sa = [],
          sb = []
        same('SAR decisions', old.convertSar(a, x, sa), now.convertSar(b, x, sb))
        same('SAR steps', sa, sb, 1e-12, 1e-12)
      }
    }
for (let i = 0; i < 64; i++)
  same('yield records', old.yieldRow(old.defaultSar(), i), now.yieldRow(now.defaultSar(), i), 1e-10, 1e-12)
for (const fit of ['ls', 'lms', 'gain', 'manual']) {
  const c = { ...old.defaultSar(), fit }
  const a = old.buildSar(c),
    b = now.buildSar(c)
  const table = (name) => readFileSync('examples/SAR/SAR_' + name + '.csv', 'utf8')
  const trainA = old.recordsFromFile(old.parseWaveText(table('train')), a)
  const trainB = now.recordsFromFile(now.parseWaveText(table('train')), b)
  const testA = old.recordsFromFile(old.parseWaveText(table('test')), a, false)
  const testB = now.recordsFromFile(now.parseWaveText(table('test')), b, false)
  same('training records', trainA, trainB)
  same('test records', testA, testB)
  const ca = old.calibrate(a, trainA),
    cb = now.calibrate(b, trainB)
  same('calibration weights', ca, cb, 1e-10, 1e-12)
  for (const external of [false, true]) {
    const ref = old.evaluateFit(a, testA, ca, external)
    same('calibration spectra', ref, now.evaluateFit(b, testB, cb, external), 1e-7, 1e-12)
    const result = now.evaluateCalibration(b, trainB, testB, external)
    same('End-to-end fit', ca, result.coef, 1e-10, 1e-12)
    same('Calibration transfer', old.transferSar(a, ca), result.fitted, 1e-9, 1e-12)
    same('Training RMS', old.errorRms(trainA, ca), result.rms, 1e-10, 1e-12)
    for (const key of ['before', 'after']) {
      same('Validation FFT', ref[key].spectrum, result[key].spectrum, 1e-7, 1e-12)
      same('Validation SNDR', ref[key].sndr, result[key].sndr, 1e-9, 1e-12)
      same('Validation waveform', ref[key].x, key === 'before' ? result.raw : result.corrected)
    }
  }
  same('validation codes', old.evaluateFit(a, testA, ca).after.x, now.evaluateFit(b, testB, cb).after.x)
}
for (const sections of [1, 2, 3]) {
  const c = { ...old.defaultSar(), sections, top: 2.3, bridgePar: 0.25, bottom: 5 }
  const a = old.buildSar(c),
    b = now.buildSar(c)
  for (const [strategy] of old.strategies)
    for (const x of [0, 0.123, 0.5, 0.712, 1]) {
      same('reference charge', old.switching(a, strategy, x), now.switching(b, strategy, x), 1e-10, 1e-12)
    }
}
const scopeText = readFileSync('examples/SAR/SAR_scope.csv', 'utf8')
const setting = { clk: 1, vp: 2, vn: 3, bit: 4, fall: false, level: 0.5, delay: 0, skip: 0 }
same(
  'waveform alignment',
  old.alignTrace(old.parseWaveText(scopeText), setting, 12),
  now.alignTrace(now.parseWaveText(scopeText), setting, 12),
)
for (const mask of [-1, 4]) {
  const config = { ...setting, bit: mask, skip: 1 }
  same(
    'plate decisions',
    old.alignTrace(old.parseWaveText(scopeText), config, 10),
    now.alignTrace(now.parseWaveText(scopeText), config, 10),
  )
}
for (const name of [
  'ViVA_DOUT_EOC.vcsv',
  'ViVA_Differential.csv',
  'Spectre_12bit.csv',
  'SAR_EOC_settling.csv',
]) {
  function scopeSnapshot(api) {
    const d = api.parseWaveText(readFileSync('examples/' + name, 'utf8'))
    const info = api.describe(d, api.defaults)
    const raw = api.scopeChannels(d, info, info.initial)
    const rows = api.scopeChannels(d, info, { ...info.initial, time: -1, sampling: 'rows' })
    const { source } = api.extract(d, info, info.initial, api.defaults)
    const output = api.outputLane(source, source.params.fs)
    const uniform = api.outputLane({ ...source, times: undefined }, source.params.fs)
    return { raw, rows, output, uniform }
  }
  same('scope channel grids', scopeSnapshot(old), scopeSnapshot(now))
}
function delayFixture(api) {
  const data = api.parseWaveText(readFileSync('examples/SAR_EOC_settling.csv', 'utf8'))
  const info = api.describe(data, api.defaults)
  const { source } = api.extract(data, info, info.initial, api.defaults)
  return api.sweepDelay(
    data,
    { capture: source.capture, params: source.params },
    { start: 0, end: 90e-9, step: 2.5e-9, tolerance: 0.5 },
  )
}
same('delay sweep', delayFixture(old), delayFixture(now), 1e-9, 1e-12)
function phaseInputs(api, source, grid, many) {
  const raw = api.parseWaveText(readFileSync('examples/' + source, 'utf8'))
  const info = api.describe(raw, api.defaults)
  const initial = grid ? { ...info.initial, sampling: 'grid', fs: 1e7 } : info.initial
  const record = api.extract(raw, info, initial, api.defaults).source
  const params = many
    ? { ...record.params, n: 199, start: 13, frames: 4, win: 'BH7', search: 'band' }
    : record.params
  const progress = []
  const result = api.sweepDelay(
    raw,
    { capture: record.capture, params },
    { start: 0, end: 40e-9, step: 5e-9, tolerance: 0.5 },
    (n) => progress.push(n),
  )
  assert.deepEqual(progress, [1, 2, 3, 4, 5, 6, 7, 8, 9])
  return result
}
for (const [file, grid] of [
  ['ViVA_DOUT_EOC.vcsv', false],
  ['ViVA_Differential.csv', true],
]) {
  for (const many of [false, true])
    same('phase groups', phaseInputs(old, file, grid, many), phaseInputs(now, file, grid, many), 1e-9, 1e-12)
}
function corners(api) {
  const rows = readdirSync('examples/PVT').map((f, index) => {
    const data = api.parseWaveText(readFileSync('examples/PVT/' + f, 'utf8'))
    const a = api.measure(data, { params: api.defaults, automatic: true })
    return { index, name: f, ...api.corner(f), result: api.summarize(a) }
  })
  const limits = { sndr: 65, sfdr: 75, enob: 10.5 }
  return {
    rows,
    grades: rows.map((r) => api.grade(r, limits)),
    table: api.batchTable(
      [
        ...rows,
        { ...rows[0], name: 'tie.csv', index: rows.length },
        { index: rows.length + 1, name: 'failed', process: '', error: 'invalid' },
      ],
      limits,
      { params: { ...api.defaults, n: 4096, frames: 1 } },
    ),
    noPlan: api.batchTable(rows, limits),
    summary: ['sndr', 'sfdr', 'enob'].map((k) => api.statistics(rows, k)),
  }
}
same('PVT corners', corners(old), corners(now), 1e-9, 1e-12)
for (const n of [64, 127, 1024, 10001, 65536])
  for (const f of [0, 40, 810000, 5000001]) {
    same('coherent sampling', old.coherent(1e7, n, f), now.coherent(1e7, n, f))
  }
for (const bits of [4, 8, 12])
  for (const kind of ['binary', 'split', 'thermo']) {
    const args = [bits, 2, 0.75, 0.5, kind, 113, { label: 'B2', percent: 1.25 }]
    const a = old.capArray(...args),
      b = now.capArray(...args)
    same('CDAC structures', a, b, 1e-12, 1e-12)
    same('CDAC reconstructed', old.cdacStream(a.transfer, bits), now.cdacStream(b.transfer, bits))
    same('centroid', old.centroid(bits), now.centroid(bits))
    for (const mcs of [true, false])
      same(
        'basic switching',
        old.switchTrace(bits, 0.788, 1.2, 2, mcs),
        now.switchTrace(bits, 0.788, 1.2, 2, mcs),
      )
    same('settling', old.settling(2e7, bits, 0.42), now.settling(2e7, bits, 0.42))
    same('noise budget', old.budget(bits, 1.2, 1e6, 8, 27, 9e5), now.budget(bits, 1.2, 1e6, 8, 27, 9e5))
  }
for (const win of old.winTypes) same('window radii', old.widthFor(win), now.widthFor(win))
for (const [loop] of old.loops) {
  const p = { ...old.simDefault, loop, cap: 1.4 }
  same('behavioral simulators', old.simulate(p), now.simulate(p), 1e-11, 1e-12)
}
for (const order of [1, 2, 3]) {
  const p = old.designPreset(order)
  same('NTF roots', p, now.designPreset(order))
  const v = old.ntfResponse(p.zeros, p.poles, 16, 10)
  same('NTF response', v, now.ntfResponse(p.zeros, p.poles, 16, 10), 1e-10, 1e-12)
  same(
    'NTF feedback',
    old.closedLoopNTF(v.den, v.num, 10, 16, -1),
    now.closedLoopNTF(v.den, v.num, 10, 16, -1),
    1e-10,
    1e-12,
  )
}
for (const n of [1024, 8192]) {
  const c = old.defaultSar()
  same(
    'SAR generated records',
    old.sarStream(old.buildSar(c), n),
    now.sarStream(now.buildSar(c), n),
    1e-12,
    1e-12,
  )
}
for (const [loop] of old.architectures)
  for (const shared of [true, false]) {
    const p = {
      ...old.defaultLoop(),
      n: 4096,
      warm: 256,
      loop,
      shared,
      thermal: true,
      sampleNoise: 0.012,
      jitter: 0.85,
      resNoise: 0.01,
    }
    const sar = old.defaultSar()
    const a = old.simulateLoop(p, sar),
      b = now.simulateLoop(p, sar)
    same('NS-SAR sample state', a, b, 1e-10, 1e-12)
    if (loop === 'EF2' || loop === 'SAR') {
      const before = old.analyze(a.source, a.source.params)
      const after = now.analyze(b.source, b.source.params)
      same('NS-SAR matched records', old.matchRecord(a, before), now.matchRecord(b, after), 1e-7, 1e-12)
    }
    same('NS-SAR theory', old.loopTheory(p, p.bits), now.loopTheory(p, p.bits), 1e-9, 1e-12)
    for (const index of [0, 137, 4095]) {
      same(
        'decision replay',
        old.replay(p, old.loopArray(p, sar), a, index),
        now.replay(p, now.loopArray(p, sar), b, index),
        1e-10,
        1e-12,
      )
    }
  }
for (const example of [true, false]) {
  for (const [process, vdd, temp, run] of [
    ['FF', 1.98, -40, '004'],
    ['TYP', 0.7, 27, '33'],
    ['private', undefined, undefined, 'invalid'],
    ['SLOW', 1e-7, 85, '1'.repeat(50)],
  ]) {
    const row = {
      process,
      vdd,
      temp,
      run,
      index: 0,
      name: 'private/source.csv',
      result: { fs: 15999998, sndr: 70, sfdr: 74, enob: 11.3, fin: 100000, clip: 0, unstable: false },
    }
    const plan = { params: { fs: 16e6, osr: 8 } }
    same('PVT design points', old.pvtPoint(row, plan, example), now.pvtPoint(row, plan, example))
  }
  const source = { ...old.makeDemo(), demo: example }
  const a = old.analyze(source, source.params)
  same('spectrum design points', old.spectrumPoint(a), now.spectrumPoint(a))
}
for (const [arch, title] of [
  ['S-i-n-g-le Slope', ''],
  ['SS', 'SAR NS'],
  ['TI/SAR', 'N-oise Shaping'],
  ['Pipelined', 'SAR internal NS---SAR'],
  ['SAR', 'NS -\tSAR'],
  ['SDSC', ''],
  ['SS_1', ''],
])
  same('Family boundaries', old.classify(arch, title), now.classify(arch, title))
same('Murmann classification and links', old.papers, now.papers)
for (const axis of old.axes)
  same('Survey statistics', old.distribution(old.papers, axis), now.distribution(now.papers, axis))
for (const d of [
  { fs: 1e6, bw: 1e4 },
  { fs: 130e6, bw: 65e6 },
  { fs: 5e9, bw: 2.1e9 },
]) {
  for (const k of [...old.factors, Infinity])
    same(
      'Survey neighbor order',
      old.neighbors(old.papers, d, k).map((p) => p.index),
      now.neighbors(now.papers, d, k).map((p) => p.index),
    )
}
function compareDesigns(lib) {
  const points = lib.papers
    .filter((p) => p.sndr != null && p.bw <= p.fs / 2)
    .slice(0, 6)
    .map(({ fs, bw, sndr, power }, i) => ({
      fs,
      bw,
      sndr,
      power,
      fin: null,
      name: 'ADC ' + i,
      source: 'manual',
    }))
  let bench = lib.appendDesigns(lib.emptyBenchmark, points.slice(0, 4), 2)
  bench = lib.appendDesigns(bench, points.slice(4))
  return points.flatMap((point, i) => {
    const selected = lib.selectDesign(bench, i)
    return points.map((_, j) => [
      lib.designTable(lib.editDesignPoint(selected, j, point)),
      lib.editDesignPoint(selected, j, null),
    ])
  })
}
same('6-point design state', compareDesigns(old), compareDesigns(now))
for (const key of ['fs', 'bw', 'sndr', 'power'])
  for (const v of ['1e6', undefined, 1e-40, -Infinity, NaN, 0, 1e18]) {
    const d = { name: 'ADC', fs: 1e6, bw: 0.25e6, sndr: 60, power: null, [key]: v }
    same('Design validation', old.designError(d), now.designError(d))
  }
for (const axis of old.axes)
  for (const dim of ['fs', 'bw'])
    for (const width of [335, 470, 1050])
      for (const zoom of [false, true]) {
        const project = (lib) => {
          const d = { name: 'ADC', source: 'manual', fs: 1e7, bw: 1e6, fin: null, power: 0.001, sndr: 74 }
          const bench = lib.appendDesigns(lib.emptyBenchmark, [
            d,
            d,
            { ...d, fs: 5e8 },
            { ...d, power: null },
          ])
          const { value, x, y, dots, ...fixed } = lib.scales(axis, dim, width, 375, {
            ...bench,
            view: zoom ? 'zoom' : 'all',
          })
          return {
            fixed,
            xy: dots.map(({ p, cx, cy }) => [p.index, cx, cy, value(p)]),
            origin: [x(1e4), y(15)],
          }
        }
        same('Survey layout pixels', project(old), project(now), 1e-9, 1e-12)
      }
for (const field of ['n', 'start', 'fs', 'frames', 'dcBins', 'osr', 'radius', 'nh', 'fin'])
  for (const x of [NaN, -1, 0, 0.5, 1, 6, 64, 128, 1e6, Infinity]) {
    const p = { ...old.defaults, search: 'manual', fin: 1e5, [field]: x }
    const s = { samples: { length: 65536 } }
    same('FFT draft validation', old.valid(s, p), now.valid(s, p))
  }
for (const v of [
  -Infinity,
  -1e9,
  -0.00000001,
  -0,
  1e-14,
  0.00099999999999,
  1,
  999.99999999999,
  1e6,
  1e12,
  1.005,
  NaN,
])
  for (const digits of [0, 1, 2, 6, 9])
    for (const f of ['hz', 'metric', 'short', 'timeLabel', 'num'])
      same('Displayed units', old[f](v, digits), now[f](v, digits))
{
  const p = { ...old.defaults, n: 2048, frames: 2 }
  const s = {
    params: p,
    name: 'review',
    bits: 12,
    times: Float64Array.from({ length: 4096 }, (_, i) => i / 11e6),
    capture: {
      clock: 'EOC',
      settings: { sampling: 'edge' },
      near: 12,
      deltaPct: 2,
      minPeriod: 1e-7,
      maxPeriod: 1.2e-7,
      maxGap: 3e-7,
      warnings: ['有波动', '复核'],
    },
    samples: Float64Array.from({ length: 4096 }, (_, i) =>
      Math.max(-1, Math.min(1, (i > 2048 ? 0.8 : 1.15) * Math.sin((2 * Math.PI * 5 * i) / 2048))),
    ),
  }
  const prev = old.analyze(s, p),
    cur = now.analyze(s, p)
  same('Timing evidence', old.diagnose(prev), now.diagnose(cur))
  same('Timing warnings', old.issues(prev), now.issues(cur))
}
for (const names of [
  ['CLK', 'EOC', 'D<1>', 'D<0>', 'VOUTP', 'VOUTN'],
  ['invalid', 'aclk', 'data_ready', 'D.2', 'D_0', 'VOP', 'VON'],
  ['adc_clk', 'D[0]', 'D<0>', 'D(2)', 'VoutPos (V)', 'VoutNeg'],
  ['adc_clk', 'D[0]', 'D<0>', 'D(2)', '/out+', '/out-'],
  ['clock', 'dout<11:0>', 'clk_out', 'D[0]', 'D[1]'],
  ['CLK', '/A/DOUT\\<0\\> [V]', '/A/DOUT\\<1\\> (logic)', 'DRDY'],
  ['conv_done', 'abc_1', 'abc_2', 'bit0', 'bit1', 'b0', 'b1', 'Y[0]', 'Y[2]'],
  ['adc_clk', 'adc_out', 'code'],
  ['adc_clk', 'data', 'word'],
  ['A', 'B'],
  ['Vout', 'CLK'],
  ['CLOCK'],
]) {
  const raw = {
    name: 'headers',
    rows: 4,
    format: 'table',
    notices: [],
    cols: [
      { name: 'time', kind: 'time', v: Float64Array.from([0, 1, 2, 3]) },
      ...names.map((name) => ({ name, kind: 'real', clockOf: 0, v: Float64Array.from([-4, 0, 1, 7]) })),
    ],
  }
  const a = old.describe(raw, old.defaults),
    b = now.describe(raw, now.defaults)
  same('Ambiguous channel names', a, b)
  for (const msb of [true, false]) {
    const p = { ...a.initial, msb }
    same('Channel order', old.useIds(a, p), now.useIds(b, p))
  }
}
for (const { data, expected } of matSamples()) {
  const a = old.parseMat(data),
    b = now.parseMat(data)
  same('MAT real matrix decode', a, b)
  same('MAT expected values', expected, b)
  assert.throws(() => now.parseMat(data.subarray(0, data.length - 8)))
}
{
  const rows = [
    ['file', 'index', 'value', 'notes'],
    ['=1+1', 72, -1.35, 'α & β <1>'],
    [' @Risk', undefined, Infinity, 'x\ny'],
    ['a"b', -1, NaN, '\0test'],
    [' \t-2', 1e-30, 0, ' '],
  ]
  same('CSV quotes and text', old.toCSV(rows), now.toCSV(rows))
  const unpack = (lib) =>
    Object.fromEntries(
      Object.entries(unzipSync(lib.workbook(rows))).map(([key, bytes]) => [
        key,
        new TextDecoder().decode(bytes),
      ]),
    )
  same('PVT workbook XML', unpack(old), unpack(now))
  for (const n of [0, 1, 4095, 4096, 4097, 18000]) {
    const line = (i) => [i, i * 1e-9, Math.sin(i)].join(',')
    const expected = ['k,t,x', ...Array.from({ length: n }, (_, i) => line(i))].join('\r\n')
    same('Sample CSV boundaries', expected, now.csvChunks('k,t,x', n, line).join(''))
  }
}
for (const shared of [false, true]) {
  const p = { ...old.defaultLoop(), shared, omit: shared ? ['sigma'] : [], n: 4096, seed: 99999999 }
  const c = old.defaultSar()
  for (const mode of ['architecture', 'grid', 'osr', 'gain', 'level', 'ablation', 'repeat']) {
    const a = old.scanPoints(p, mode),
      b = now.scanPoints(p, mode)
    same('Sweep plan and settings', a, b)
    for (const i of [...new Set([0, Math.floor(a.length / 2), a.length - 1])])
      same('Sweep measurements', old.measureLoop(a[i], c), now.measureLoop(b[i], c), 1e-8, 1e-12)
  }
}
for (const value of [undefined, null, '10e6'])
  for (const fn of ['metric', 'hz', 'short']) same('Missing values', old[fn](value), now[fn](value))
for (const process of ['TT', 'SLOW', 'FF', 'TYP', 'UNKNOWN', 'OFFSET'])
  for (const mv of ['1P8V', '1.80V', '1800mV', 'VDD0P982V'])
    for (const t of ['-40°C', '+25.5C', '27C', '125p4C'])
      for (const seed of ['MC_0007', 'Run=003', 'Seed-100', 'MONTECARLO09', 'MC3XX']) {
        const file = [process, mv, t, seed].join('_') + '.vcsv'
        same('PVT filename fields', old.corner(file), now.corner(file))
      }
same('Delay tutorial', old.delayExample(), now.delayExample())
const oldBatch = old.pvtExamples()
const newBatch = now.pvtExamples()
for (let j = 0; j < oldBatch.length; j++) {
  same('PVT tutorial files', oldBatch[j].name, newBatch[j].name)
  same('PVT tutorial files', await oldBatch[j].text(), await newBatch[j].text())
}
for (const name of ['ViVA_DOUT_EOC.vcsv', 'ViVA_Differential.csv', 'Spectre_12bit.csv']) {
  const raw = now.parseWaveText(readFileSync('examples/' + name, 'utf8'))
  const info = now.describe(raw, now.defaults)
  const capture = now.extract(raw, info, info.initial, now.defaults).source.capture
  const reordered = {
    ...info,
    channels: info.channels
      .slice()
      .reverse()
      .map((ch, id) => ({ ...ch, id })),
  }
  same('PVT column remap', old.remap(reordered, capture), now.remap(reordered, capture))
}
{
  for (const n of [64, 128, 694, 695, 4096, 65536]) {
    const source = {
      name: '本地.csv',
      params: { ...old.defaults, n },
      samples: Float64Array.from({ length: n }, (_, i) => (i % 43 === 0 ? -0 : Math.sin(i))),
      times: Float64Array.from({ length: n }, (_, i) => i / 1e7),
    }
    const file = new File(['data'], 'local.csv')
    source.localFile = file
    const s = {
      sources: [source, { ...source, alias: 'copy' }],
      active: 0,
      page: 'fft',
      options: old.defaultDensity,
      tools: {},
    }
    const a = old.encodeProject(s),
      b = now.encodeProject(s)
    same('ADCP archive bytes', new Uint8Array(await a.arrayBuffer()), new Uint8Array(await b.arrayBuffer()))
    const recovered = await now.decodeProject(a)
    assert.equal(recovered.sources[0].localFile, recovered.sources[1].localFile)
    assert.equal(recovered.sources[0].samples, recovered.sources[1].samples)
    const legacy = await old.decodeProject(b)
    for (const k of ['samples', 'times']) {
      same('ADCP Float64 round-trip', legacy.sources[0][k], recovered.sources[0][k])
      assert.deepEqual(recovered.sources[0][k], source[k])
    }
  }
}
for (const sections of [1, 2, 3])
  for (const stray of [0, 0.625, 3.5]) {
    const c = { ...old.defaultSar(), sections, top: stray, bottom: stray, bridgePar: stray }
    same('Differential Spectre text', old.spectreSar(old.buildSar(c)), now.spectreSar(now.buildSar(c)))
  }
{
  const sources = [old.makeDemo(0), old.makeDemo(2)]
  const traces = sources.map((src, i) =>
    old.traceOf(old.analyze(src, { ...src.params, n: 4096 }), i ? 'B (2)' : 'A & <1>'),
  )
  for (const count of [1, 2])
    for (const log of [false, true])
      for (const zoom of [false, true])
        for (const mono of [false, true]) {
          const style = { ...old.initialStyle(traces[0]), width: 130, log, mono, zoom, psd: zoom }
          const a = old.compose(traces.slice(0, count), style),
            b = now.compose(traces.slice(0, count), style)
          same('Paper plot geometry', a, b, 1e-9, 1e-12)
          same('Print SVG', old.vectorSVG(a), now.vectorSVG(b))
          same('Screen SVG', old.vectorSVG(a, true), now.vectorSVG(b, true))
          same('Vector PDF bytes', old.vectorPDF(a), now.vectorPDF(b))
        }
}
for (const mode of ['ramp', 'sine', 'dc'])
  for (const bits of [6, 12]) {
    const o = { ...old.defaultDensity, mode, bits, known: true }
    const rows = old.exampleCounts(o)
    const source = old.density(rows, o)
    const current = now.density(rows, o)
    same(
      'Density report cells',
      old.densityRows(source, o, 'a,b'),
      now.densityRows(current, o, 'a,b'),
      1e-10,
      1e-12,
    )
    for (const view of ['count', 'percent', 'dnl', 'inl', 'transition'])
      for (const narrow of [true, false]) {
        const a = old.densityPlot(narrow ? [source] : [source, source], view, mode === 'dc', true, narrow)
        const b = now.densityPlot(narrow ? [current] : [current, current], view, mode === 'dc', true, narrow)
        same('Static drawing', a.drawing, b.drawing, 1e-9, 1e-12)
        same('Static axis ends', [a.x0, a.x1, a.x(a.x0), a.x(a.x1)], [b.x0, b.x1, b.x(b.x0), b.x(b.x1)])
        same('Static SVG', old.vectorSVG(a.drawing), now.vectorSVG(b.drawing))
      }
  }
for (const k of old.axes)
  for (const v of [null, NaN, -1, 0, 1e-9, 0.0001, 0.03, 1, 1.0005, 12.3, 1e5, 1e9]) {
    same('Displayed design units', old.reading(v, k), now.reading(v, k))
    for (const u of [null, 0, 0.001, 1, 50])
      same('Design differences', old.difference(v, u, k), now.difference(v, u, k))
  }
same('Literature index and links', old.publications, now.publications)
for (const q of [
  '',
  'EF',
  'ef',
  'TI',
  'DWA',
  'DEM',
  'MES',
  'Band–pass',
  '误差反馈',
  'NS SAR',
  'Noise-Shaping SAR',
  'σδ',
  '三阶',
  'NＴＦ',
  '时间交织',
  'pipeline',
  'TCAS II',
  'k t / c',
  'ss',
  'passive',
  'JSSC 2023',
  'δσ',
  'https://doi.org/10.1109',
  'DOI: 10.1109',
  'mismatch error shaping',
  'ciff ef',
]) {
  const older = old.matcher(q),
    newer = now.matcher(q)
  same(
    'Literature queries',
    old.publications.filter((p) => older(p.text)).map((p) => p.id),
    now.publications.filter((p) => newer(p.text)).map((p) => p.id),
  )
  same(
    'Survey queries',
    old.papers.filter((p) => older(p.text)).map((p) => p.index),
    now.papers.filter((p) => newer(p.text)).map((p) => p.index),
  )
}
for (const key of ['fs', 'bw']) {
  same('Survey preset list', old.presets(key), now.presets(key))
  for (const range of [
    ...old.presets(key),
    ...['.1', '0.00003', '1.5e-2', '0.3', '2', '-2', '0x10', '1e+', '1_2', '0', '1e99', '1e-28', ''].map(
      (min) => ({ min, max: '1.00', unit: 2, custom: true }),
    ),
  ]) {
    const { includes, ...a } = old.interval(range)
    const { includes: check, ...b } = now.interval(range)
    same('Survey range endpoints', a, b)
    for (const x of [null, 1, 30, 1e4, 1e8]) same('Survey range checks', includes(x), check(x))
    for (let unit = 0; unit < 4; unit++)
      same('Converted range units', old.convertUnit(range, unit), now.convertUnit(range, unit))
  }
}
{
  const a = old.buildSar(old.defaultSar()),
    b = now.buildSar(now.defaultSar())
  for (const sine of [true, false])
    same(
      'SAR serialized decisions',
      old.trainingRows(a, old.sarRecords(a, 1024, sine)),
      now.trainingRows(b, now.sarRecords(b, 1024, sine)),
    )
  for (const invalid of [
    { bits: '10' },
    { sigma: '0.2' },
    { epochs: 101 },
    { pattern: [] },
    { trim: [NaN] },
    { seed: 1.25 },
    { fit: 'lmsx' },
  ]) {
    for (const api of [old, now]) assert.throws(() => api.checkSar({ ...api.defaultSar(), ...invalid }))
  }
}
// Emit exact tolerances and maxima only after the full reference run has passed.
// Counts are scalar comparisons, not independent experimental runs.
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const groups = Object.values(results)
const report = {
  schema: 1,
  version,
  baseline,
  runtime: process.version,
  platform: process.platform,
  rule: '|new - reference| <= absoluteTolerance + relativeTolerance * |reference|',
  groups: groups.length,
  numbers: groups.reduce((n, r) => n + r.values, 0),
  nonfinite: groups.reduce((n, r) => n + r.nonfinite, 0),
  otherValues: groups.reduce((n, r) => n + r.otherValues, 0),
  results,
}
writeFileSync('test-results/parity.json', JSON.stringify(report, null, 2) + '\n')
console.log('Reference commit:', baseline)
console.table(results)
console.log(
  'Verified',
  report.groups,
  'groups,',
  report.numbers,
  'numbers,',
  report.otherValues,
  'other scalar values. See test-results/parity.json.',
)

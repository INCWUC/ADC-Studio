import fs from 'node:fs'
import assert from 'node:assert/strict'
import {
  buildSar,
  defaultSar,
  checkSar,
  presetWeights,
  replaceWeights,
  convertSar,
  transferSar,
  redundancy,
  yieldRow,
  switching,
  strategies,
  alignmentExample,
  alignTrace,
  sarRecords,
  calibrate,
  errorRms,
  recordsFromFile,
  evaluateFit,
  parseWaveText,
  spectreSar,
  defaultDensity,
  encodeProject,
  decodeProject,
  makeDemo,
  validCoeff,
} from '../test-results/math.mjs'
const near = (v, w, eps = 1e-8) => assert.ok(Math.abs(v - w) < eps, v + ' vs ' + w)
const total = (a) => a.reduce((s, x) => s + x, 0)
const config = defaultSar()
for (const sections of [1, 2, 3])
  for (const extra of [0, 1, 2, 4])
    for (const centered of [false, true]) {
      const c = {
        ...config,
        sections,
        centered,
        sigma: 0,
        tau: 0,
        ...replaceWeights(8, presetWeights(8, extra)),
      }
      const a = buildSar(c),
        r = transferSar(a)
      near(total(a.actual), 255)
      a.actual.forEach((v, i) => near(v, c.weights[i]))
      near(r.dPeak, 0)
      near(r.iPeak, 0)
      assert.equal(r.missing + r.reversals, 0)
      assert.equal(redundancy(a).gaps.length, 0)
      assert.ok(spectreSar(a).includes('ends sar_cdac'))
      for (let code = 0; code < 256; code++) {
        const u = (code + 0.5) / 256
        assert.equal(convertSar(a, u * 256).code, code)
        if (!extra && !centered)
          for (const [mode] of strategies) {
            const sw = switching(a, mode, u, false)
            assert.equal(sw.code, code, mode + ' code ' + code)
            near(total(sw.q), 0)
            near(sw.energy, c.vref * (sw.q[2] + sw.q[1] / 2))
          }
      }
    }
assert.throws(() => checkSar({ ...config, bits: 31 }))
assert.throws(() => checkSar({ ...config, trim: [] }))
assert.throws(() => checkSar({ ...config, pattern: ['bad'] }))
assert.throws(() => checkSar({ ...config, weights: config.weights.map(() => NaN) }))
assert.equal(validCoeff({ weights: [1, 2], bias: 0 }, 12), false)
const sparse = buildSar({ ...config, ...replaceWeights(4, [8, 4, 2, 2]), tau: 0, sigma: 0 })
assert.deepEqual(redundancy(sparse).gaps, [1, 3, 5, 7, 9, 11, 13])
assert.equal(transferSar(sparse).missing, 7)
const net = buildSar({ ...config, sections: 3, top: 2.3, bridgePar: 0.25, bottom: 5 })
for (const [mode] of strategies) near(total(switching(net, mode).q), 0)
const sampled = transferSar(net)
near(total(sampled.width), 1024)
const slow = buildSar({ ...config, time: 0.1, tau: 1 })
assert.ok(redundancy(slow).rows[0].margin < 0)
assert.ok(transferSar(slow).missing > 0)
assert.deepEqual(yieldRow(config, 0), yieldRow(config, 0))
assert.notDeepEqual(yieldRow(config, 0), yieldRow(config, 1))
assert.equal(yieldRow({ ...config, seed: 1e8 }, 1).seed, 1)
const a = buildSar(config),
  rows = switching(a, 'mcs').rows
const read = (name) => parseWaveText(fs.readFileSync('examples/SAR/SAR_' + name + '.csv', 'utf8'))
const settings = { clk: 1, vp: 2, vn: 3, bit: 4, fall: false, level: 0.5, delay: 0, skip: 0 }
const aligned = alignTrace(read('scope'), settings, a.n)
for (const invalid of [{ vn: settings.vp }, { bit: settings.clk }, { clk: 0.5 }, { skip: -1 }]) {
  assert.throws(() => alignTrace(read('scope'), { ...settings, ...invalid }, a.n), /独立|单调时间轴|判决次数/)
}
aligned.forEach((r, i) => {
  near(r.vp, rows[i].vp)
  near(r.vn, rows[i].vn)
  near(r.time * 1e9, 10 * i + 2)
  assert.equal(r.decision, rows[i].decision)
})
assert.throws(() => alignTrace(parseWaveText(alignmentExample(rows)), { ...settings, skip: 1 }, a.n))
const train = recordsFromFile(read('train'), a),
  test = recordsFromFile(read('test'), a, false)
assert.deepEqual(train.masks, sarRecords(a).masks)
assert.deepEqual(test.masks, sarRecords(a, 8192, true).masks)
const fitted = calibrate(a, train)
const initial = errorRms(train, { weights: config.weights, bias: 0 })
assert.ok(errorRms(train, fitted) < initial)
const metrics = evaluateFit(a, test, fitted)
assert.ok(metrics.after.sndr > metrics.before.sndr)
assert.equal(transferSar(a, fitted).missing, 2)
for (const fit of ['lms', 'gain', 'manual']) {
  const lab = buildSar({ ...config, fit })
  const c = calibrate(lab, train)
  assert.ok(validCoeff(c, a.n))
  if (fit === 'manual') assert.deepEqual(c, config.correction)
  else assert.ok(errorRms(train, c) <= initial + 0.0001)
}
const singular = { ...train, masks: new Uint32Array(train.x.length) }
assert.throws(() => calibrate(a, singular), /不满秩/)
assert.throws(() => recordsFromFile(parseWaveText('DOUT,VIN\n3,1\n2,2'), a), /D1/)
const snapshot = {
  sources: [makeDemo()],
  active: 0,
  page: 'cdac',
  options: defaultDensity,
  tools: { 'sar-lab': config },
}
const restored = await decodeProject(encodeProject(snapshot))
assert.deepEqual(restored.tools['sar-lab'], config)
await assert.rejects(
  decodeProject(encodeProject({ ...snapshot, tools: { 'sar-lab': { ...config, weights: [] } } })),
)
console.log(
  'SAR bit trials, 24 ideal arrays, reference charge, gaps, timing, rank, calibration and project tests passed',
)

// Executable versions of the workflows in docs/scenarios*.md. Read the
// repository fixtures without regenerating or overwriting any input files.
import api from './current.mjs'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
const close = (a, b, abs) => assert.ok(Math.abs(a - b) <= abs, `${a} differs from ${b} by more than ${abs}`)
const load = (name) =>
  api.parseWaveText(readFileSync('examples/' + name, 'utf8'), 'auto', name.split('/').at(-1))
function read(name) {
  const data = load(name)
  const info = api.describe(data, api.defaults)
  const { source } = api.extract(data, info, info.initial, api.defaults)
  return { data, info, source, a: api.analyze(source, source.params) }
}

const a = read('Spectre_12bit.csv'),
  b = read('ViVA_DOUT_EOC.vcsv'),
  d = read('ViVA_Differential.csv')
assert.equal(b.info.initial.mode, 'bits')
assert.equal(b.info.initial.mapping.length, 12)
assert.equal(b.info.initial.sampling, 'edge')
assert.equal(d.info.initial.mode, 'diff')
assert.equal(a.source.samples.length, 1024)
assert.deepEqual(a.source.samples, b.source.samples)
for (let i = 0; i < 1024; i++) close(a.source.times[i], b.source.times[i], 1e-18)
close(a.a.p.fs, 10e6, 1e-6)
assert.equal(a.a.peak, 83)
close(a.a.sndr, 73.833386, 1e-6)
close(d.a.thd, -80, 1e-6)
const waveforms = {
  samples: 1024,
  fs_Hz: a.a.p.fs,
  bin: a.a.peak,
  bin_center_Hz: a.a.peak * a.a.df,
  sndr_dB: a.a.sndr,
  differential_thd_dB: d.a.thd,
}

const edge = read('SAR_EOC_settling.csv')
const scan = api.sweepDelay(
  edge.data,
  { capture: edge.source.capture, params: edge.source.params },
  { start: 0, end: 90e-9, step: 2.5e-9, tolerance: 0.5 },
)
assert.equal(scan.rows.length, 37)
const { lo, hi, pick } = scan.window
assert.deepEqual([lo, hi, pick], [5, 35, 20])
const delay = {
  total: scan.rows.length,
  start_ns: scan.rows[lo].phase * 1e9,
  end_ns: scan.rows[hi].phase * 1e9,
  recommended_ns: scan.rows[pick].phase * 1e9,
  sndr_dB: scan.rows[pick].sndr,
  rejected: scan.rows.filter((r) => r.reason).length,
}
close(delay.recommended_ns, 50, 1e-9)
assert.equal(delay.rejected, 1)

const files = ['TT_1.8V_27C', 'SS_1.62V_125C', 'FF_1.98V_-40C', 'FS_1.8V_27C', 'SF_1.8V_27C'].map((k) => {
  const name = k + '.csv'
  return new File([readFileSync('examples/PVT/' + name)], name)
})
const batch = []
await api.runJob({ type: 'batch', files, options: { params: api.defaults, automatic: true } }, (m) => {
  if (m.type === 'row') batch.push(m.row)
})
assert.equal(batch.length, 5)
const limits = { sndr: 65, sfdr: 75, enob: 10.5 }
const corners = batch.map((row) => {
  assert(!row.error, row.error)
  return {
    name: row.name,
    sndr_dB: row.result.sndr,
    sfdr_dBc: row.result.sfdr,
    enob: row.result.enob,
    grade: api.grade(row, limits),
  }
})
assert.equal(corners.filter((c) => c.grade === '达标').length, 3)
assert.equal(api.statistics(batch, 'sndr').worst.process, 'SS')

const network = api.buildSar(api.defaultSar())
const training = api.recordsFromFile(load('SAR/SAR_train.csv'), network, true)
const validation = api.recordsFromFile(load('SAR/SAR_test.csv'), network, false)
const fit = api.evaluateCalibration(network, training, validation, true)
const calibration = {
  training: training.masks.length,
  validation: validation.masks.length,
  window: fit.window,
  before_dB: fit.before.sndr,
  after_dB: fit.after.sndr,
  before_rms_LSB: fit.raw_rms,
  after_rms_LSB: fit.rms,
}
assert.equal(training.masks.length, 8192)
assert.equal(validation.masks.length, 8192)
assert(calibration.after_dB > calibration.before_dB)
assert(calibration.after_rms_LSB < calibration.before_rms_LSB)

const loop = api.defaultLoop()
const run = api.simulateLoop(loop, api.defaultSar())
const measured = api.analyze(run.source, run.source.params)
const fir = api.actualPlan(api.firDefault, loop.osr)
const filtered = api.filterRecord({
  x: measured.x,
  fs: measured.p.fs,
  start: 0,
  name: run.source.name,
  win: loop.win,
  fin: run.fin,
  nh: 5,
  p: fir,
})
const converter = {
  architecture: loop.loop,
  seed: loop.seed,
  fs_Hz: measured.p.fs,
  OSR: loop.osr,
  bin: run.bin,
  sndr_dB: measured.sndr,
  factor: fir.factor,
  output_rate_Hz: filtered.a.p.fs,
  output_count: filtered.a.p.n,
  output_sndr_dB: filtered.a.sndr,
  output_bw_Hz: filtered.a.p.fs / (2 * filtered.a.p.osr),
}
assert.equal(converter.output_count, 906)
close(converter.sndr_dB, 93.87, 0.01)
close(converter.output_sndr_dB, 99.08, 0.01)

const ss = api.papers.filter((p) => p.tags.includes('SS'))
const sourceDOIs = new Set(
  JSON.parse(readFileSync('data/survey.json', 'utf8'))
    .map((r) => r.doi.toLowerCase())
    .filter(Boolean),
)
const direct = api.publications.filter((d) => d.doi && sourceDOIs.has(d.doi.toLowerCase())).length
const survey = {
  records: api.papers.length,
  single_slope: ss.length,
  with_hf: ss.filter((p) => Number.isFinite(p.sndr)).length,
  ss_and_sar: ss.filter((p) => p.tags.includes('SAR')).length,
  publications: api.publications.length,
  direct,
  linked: api.linkedCount,
  linked_points: api.linkedArticles.size,
}
assert.equal(survey.records, 751)
assert.equal(survey.single_slope, 5)
assert.equal(survey.with_hf, 4)
assert.equal(survey.ss_and_sar, 3)
assert.equal(survey.direct, 47)
assert.equal(survey.linked, 48)
assert.equal(survey.linked_points, 48)
assert.equal(survey.publications, 305)
close(calibration.before_dB, 58.727077, 1e-6)
close(calibration.after_dB, 59.396179, 1e-6)
const result = { version, waveforms, delay, limits, corners, calibration, converter, survey }
const output = JSON.stringify(result, null, 2) + '\n'
writeFileSync('test-results/scenarios.json', output)
console.log(output)

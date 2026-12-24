import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { unzipSync, strFromU8 } from 'fflate'
import {
  parseWaveText,
  cadenceSample,
  delayExample,
  defaults,
  extract,
  describe,
  analyze,
  makeDemo,
  transitionCounts,
  delayCount,
  choosePlateau,
  sweepDelay,
  delayed,
  runJob,
  pvtExamples,
  corner,
  remap,
  measure,
  grade,
  statistics,
  batchTable,
  workbook,
  diagnose,
  traceOf,
  initialStyle,
  chartError,
  compose,
  vectorPDF,
  vectorSVG,
} from '../test-results/math.mjs'

assert.equal(delayExample(), readFileSync('examples/SAR_EOC_settling.csv', 'utf8'))
const data = parseWaveText(delayExample()),
  info = describe(data, defaults)
const { source } = extract(data, info, info.initial, defaults)
const plan = { capture: source.capture, params: source.params }
const options = { start: 0, end: 90e-9, step: 2.5e-9, tolerance: 0.5 }
assert.equal(plan.capture.settings.sampling, 'edge')
assert.equal(delayCount(options), 37)
assert.throws(() => delayCount({ ...options, step: 0 }))
assert.throws(() => sweepDelay(data, plan, { ...options, end: 120e-9 }))
const sweep = sweepDelay(data, plan, options)
const { lo, hi, pick } = sweep.window
assert.deepEqual([lo, hi, pick], [5, 35, 20])
assert.ok(sweep.rows[36].reason)
assert.equal(sweep.rows[pick].changed, 0)
const rec = delayed(data, info, plan, sweep.rows[pick].phase)
assert.ok(Math.abs(rec.times[0] - 60e-9) < 1e-18)
assert.ok(Math.abs(analyze(rec, rec.params).sndr - 73.833386) < 0.00001)
const fake = [70, 70.1, 70, 99, 69, 69, 69, 69].map((sndr, i) => ({ phase: i, changed: 0, sndr }))
assert.equal(choosePlateau(fake, 0.3, true).pick, 1)
assert.equal(
  choosePlateau(
    fake.map((r) => ({ ...r, near: 1 })),
    0.3,
    true,
  ),
  undefined,
)
assert.equal(
  choosePlateau(
    fake.slice(0, 3).map((r, i) => ({ ...r, transitions: i === 1 ? 2 : 0 })),
    0.3,
    true,
  ),
  undefined,
)
const pulse = parseWaveText('time_ns,code\n0,0\n3,5\n4,0\n10,0\n20,0\n30,0\n40,0\n50,0\n60,0\n70,0\n80,0')
const pi = describe(pulse, defaults)
assert.equal(
  transitionCounts(pulse, pi, { ...pi.initial, mode: 'unsigned' }, new Float64Array([0]), 0, 5e-9, 3)[1],
  2,
)
const waveform = parseWaveText(cadenceSample('vcsv'))
const wf = describe(waveform, defaults)
const v = extract(waveform, wf, wf.initial, defaults).source
const scan = sweepDelay(
  waveform,
  { capture: v.capture, params: v.params },
  { ...options, end: 60e-9, step: 5e-9 },
)
assert.equal(scan.window.pick, 6)
assert.deepEqual(remap(wf, v.capture).mapping, wf.initial.mapping)
const sim = parseWaveText(cadenceSample('viva')),
  ii = describe(sim, defaults)
const grid = extract(sim, ii, { ...ii.initial, sampling: 'grid', fs: 1e7 }, defaults).source
assert.ok(
  sweepDelay(sim, { capture: grid.capture, params: grid.params }, { ...options, end: 40e-9, step: 1e-8 })
    .window,
)
console.log('Delay sweep, per-bit changing times, short pulses, grid, EOC and isolated outlier OK')

assert.deepEqual(corner('FF_1.98V_-40C_MC003.csv'), { process: 'FF', vdd: 1.98, temp: -40, run: '003' })
assert.equal(corner('SS_1620mV_125C.csv').vdd, 1.62)
assert.equal(corner('TT_1p8V_27C_seed42.csv').run, '42')
const files = pvtExamples(),
  events = []
const csv = await files[0].text()
for (const f of files) assert.equal(await f.text(), readFileSync('examples/PVT/' + f.name, 'utf8'))
const file = (content, name) => new File([content], name)
await runJob(
  {
    type: 'batch',
    files: [
      file('', 'empty.csv'),
      ...files,
      file(csv.replace('DOUT', 'QOUT'), 'bad.csv'),
      file(csv.split('\n').slice(0, 300).join('\n'), 'short.csv'),
      file(csv.replace('time_ns', 'time_us'), 'rate.csv'),
    ],
    options: { params: defaults, automatic: true },
  },
  (m) => events.push(m),
)
const rows = events.filter((m) => m.row).map((m) => m.row)
assert.equal(events.at(-1).type, 'done')
assert.equal(rows.length, 9)
assert.match(rows[0].error, /空/)
assert.match(rows[6].error, /信号列/)
assert.match(rows[7].error, /不足/)
assert.match(rows[8].error, /采样率/)
const stat = statistics(rows, 'sndr')
assert.equal(stat.count, 5)
assert.equal(stat.worst.process, 'SS')
assert.ok(stat.sigma > 4 && stat.sigma < 5)
const limits = { sndr: 65, enob: 10.5, sfdr: 75 }
assert.equal(grade(rows[1], limits), '达标')
assert.equal(grade(rows[2], limits), '未达标')
assert.equal(grade(rows[0], limits), '失败')
const template = events[1].plan
const order = csv
  .split('\n')
  .map((l) => l.split(',').reverse().join(','))
  .join('\n')
const reordered = measure(parseWaveText(order), { template })
assert.equal(reordered.sndr, rows[1].result.sndr)
rows[0].name = '=SUM(1,3)&<x>.csv'
const archive = unzipSync(workbook(batchTable(rows, limits, template)))
const xml = strFromU8(archive['xl/worksheets/sheet1.xml'])
assert.ok(xml.includes('=SUM(1,3)&amp;&lt;x&gt;.csv') && !xml.includes('<f>'))
console.log('PVT metrics, reordered inputs, mixed valid / invalid batches and Excel escaping OK')

const demo = makeDemo(2)
const a = analyze(demo, demo.params)
assert.ok(diagnose(a).some((v) => v.title.includes('二次谐波')))
const wrong = analyze(demo, { ...demo.params, osr: 32 })
assert.ok(!diagnose(wrong).some((v) => v.title.includes('二次谐波')))
const shaped = makeDemo(1)
const b = analyze(shaped, { ...shaped.params, osr: 1 })
assert.ok(diagnose(b).some((d) => d.title.includes('噪声谱')))
const odd = analyze(demo, { ...demo.params, n: 10001 })
assert.ok(diagnose(odd).some((d) => d.title === '相干性待核对'))
const t = traceOf(b, 'ADC A'),
  o = initialStyle(t)
assert.ok(chartError(t, { ...o, high: -180 }))
const d = compose([t, { ...t, label: 'A<&B' }], { ...o, zoom: true, log: true, mono: true, psd: true })
const svg = vectorSVG(d)
assert.match(svg, /A&lt;&amp;B/)
assert.match(svg, /Zoom/)
assert.doesNotMatch(svg, /undefined|NaN|Infinity|<image/)
const pdf = new TextDecoder().decode(vectorPDF(d))
assert.ok(pdf.startsWith('%PDF-1.4') && !pdf.includes('/Image'))
const start = Number(pdf.match(/startxref\n(\d+)/)[1])
assert.equal(pdf.slice(start, start + 4), 'xref')
console.log('Diagnostic evidence, annotation and vector output OK')

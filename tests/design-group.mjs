import assert from 'node:assert/strict'
import {
  appendDesigns,
  designList,
  designIndex,
  selectDesign,
  editDesignPoint,
  designTable,
  validMapSettings,
  emptyBenchmark,
  pvtPoint,
  scales,
  axes,
  encodeProject,
  decodeProject,
  makeDemo,
  defaultDensity,
} from '../test-results/math.mjs'

const near = (x, y) => assert.ok(Math.abs(x - y) < Math.max(1, Math.abs(y)) * 1e-10, x + ' vs ' + y)
const plan = { params: { fs: 16e6, osr: 8 } }
const row = {
  name: 'private-directory/do-not-export.csv',
  index: 0,
  process: 'TT',
  vdd: 1.8,
  temp: 27,
  run: '04',
  result: { fs: 15.999998e6, fin: 200e3, sndr: 70, clip: 0, unstable: false, enob: 11.34, sfdr: 74 },
}
const a = pvtPoint(row, plan, false)
assert.deepEqual(a, {
  name: 'TT 1.8V 27°C MC04',
  source: 'pvt',
  fs: 16e6,
  bw: 1e6,
  fin: 200e3,
  sndr: 70,
  power: null,
  review: false,
})
assert.equal(
  pvtPoint({ ...row, process: '', temp: undefined, vdd: undefined, run: undefined }, plan, true).name,
  '工况 1',
)
assert.ok(pvtPoint({ ...row, result: { ...row.result, clip: 1 } }, plan, true).review)
assert.ok(pvtPoint({ ...row, result: { ...row.result, unstable: true } }, plan, true).review)
assert.throws(() => pvtPoint({ ...row, error: 'bad input' }, plan, false))
assert.throws(() => pvtPoint({ ...row, result: undefined }, plan, false))
assert.throws(() => pvtPoint({ ...row, result: { ...row.result, sndr: NaN } }, plan, false))
const redacted = pvtPoint(
  { ...row, process: row.name, run: 'seed-4', temp: -40, vdd: undefined },
  plan,
  false,
)
assert.equal(redacted.name, '-40°C')
assert.equal(pvtPoint({ ...row, run: '0'.repeat(50) }, plan, false).name.length, 32)
assert.ok(!JSON.stringify(redacted).includes('private-directory'))
assert.equal(pvtPoint({ ...row, result: { ...row.result, fin: Infinity } }, plan, false).fin, null)
const set = Array.from({ length: 6 }, (_, i) => ({
  ...a,
  name: 'Point ' + i,
  sndr: 60 + i * 3,
  fs: 20e6 * 2 ** i,
  bw: 1e6 * (i + 1),
  power: i === 1 ? null : 1e-3 * (i + 1),
}))
const group = appendDesigns(emptyBenchmark, set, 3)
assert.equal(designIndex(group), 3)
assert.deepEqual(designList(group), set)
assert.equal(group.design.name, 'Point 3')
assert.throws(() => appendDesigns(group, [a]))
assert.throws(() => appendDesigns(group, []))
assert.throws(() => appendDesigns(group, [a], -1))
assert.throws(() => appendDesigns(emptyBenchmark, [{ ...a, fs: 1 }]))
assert.throws(() => selectDesign(group, 6))
const walden = (p) =>
  p.power === null ? null : (p.power * 1e15) / (2 * p.bw * Math.pow(2, (p.sndr - 1.76) / 6.02))
const schreier = (p) => (p.power === null ? null : p.sndr + 10 * Math.log10(p.bw / p.power))
for (let ref = 0; ref < 6; ref++) {
  const active = selectDesign(group, ref)
  assert.deepEqual(designList(active), set)
  assert.equal(designIndex(active), ref)
  const base = set[ref]
  const table = designTable(active)
  assert.equal(table.length, 7)
  for (let i = 0; i < 6; i++) {
    const cells = table[i + 1]
    const p = set[i]
    assert.equal(cells.length, table[0].length)
    assert.equal(cells[0], 'ABCDEF'[i])
    assert.equal(cells[2], Number(i === ref))
    near(cells[7], p.fs / (2 * p.bw))
    near(cells[13], p.sndr - base.sndr)
    if (p.power === null || base.power === null) {
      assert.deepEqual(cells.slice(-3), [null, null, null])
    } else {
      near(cells[14], p.power / base.power)
      near(cells[15], walden(p) / walden(base))
      near(cells[16], schreier(p) - schreier(base))
    }
    const removed = editDesignPoint(active, i, null)
    assert.deepEqual(
      designList(removed),
      set.filter((_, k) => k !== i),
    )
    if (ref !== i) assert.equal(removed.design, base)
    const edited = editDesignPoint(active, i, a)
    assert.equal(designList(edited)[i], a)
    assert.equal(edited.design, ref === i ? a : base)
  }
  for (const axis of axes)
    for (const key of ['fs', 'bw']) {
      const plot = scales(axis, key, 270, 270, { ...active, view: 'near' })
      assert.equal(plot.markers.length, axis === 'sndr' ? 6 : 5)
      assert.equal(plot.marker === null, axis !== 'sndr' && ref === 1)
      for (const m of plot.markers) {
        assert.ok(m.cx >= plot.L && m.cx <= plot.R && m.cy >= plot.T && m.cy <= plot.B)
      }
    }
}
const far = scales('sndr', 'fs', 900, 430, selectDesign(group, 0))
assert.equal(far.status[5], '图外')
assert.ok(!far.markers.some((m) => m.index === 5))
const single = appendDesigns(emptyBenchmark, [a])
assert.deepEqual(single, { design: a, factor: 2, view: 'zoom' })
assert.deepEqual(editDesignPoint(single, 0, null), emptyBenchmark)
assert.deepEqual(editDesignPoint(appendDesigns(single, [set[2]]), 1, null), single)
assert.equal(designList(group)[0], set[0])
console.log(
  'PVT plan vs observed clock, quality flags, six reference choices, edit/remove and independent FoM/ratio checks OK',
)

// Equal measurements must not be displaced to make their labels fit.
for (const w of [245, 320, 425, 780, 1056])
  for (const v of ['zoom', 'all', 'near'])
    for (const sndr of [2, 70, 165]) {
      const equal = appendDesigns(
        emptyBenchmark,
        Array.from({ length: 6 }, () => ({ ...a, sndr })),
        2,
      )
      const g = scales('sndr', 'fs', w, 260, { ...equal, view: v })
      assert.equal(g.labels.length, 6)
      for (const label of g.labels) {
        assert.equal(label.cx, g.marker.cx)
        assert.equal(label.cy, g.marker.cy)
        assert.ok(label.x >= g.L + 10 && label.x <= g.R - 10 && label.y >= g.T + 10 && label.y <= g.B - 10)
        for (const other of g.labels)
          if (other !== label) assert.ok(Math.hypot(other.x - label.x, other.y - label.y) >= 24)
      }
    }
const state = {
  page: 'map',
  active: 0,
  sources: [makeDemo(0)],
  options: defaultDensity,
  tools: { 'map-benchmark': group, 'map-sort': 'nearest' },
}
const file = encodeProject(state)
assert.ok(file.size < 4200)
assert.deepEqual((await decodeProject(file)).tools, state.tools)
const invalidGroups = [
  null,
  { index: -1, others: [a] },
  { index: 2, others: [a] },
  { index: 0, others: [] },
  { index: 0, others: set },
  { index: 0, others: 'bad' },
  { index: 0, others: [{ ...a, review: 1 }] },
  { index: 0, others: [{ ...a, source: 'unknown' }] },
  { index: 0, others: [null] },
  { index: 0, others: [{ ...a, power: -1 }] },
]
for (const bad of invalidGroups) {
  const tools = { 'map-benchmark': { ...group, group: bad } }
  assert.equal(validMapSettings(tools), false)
  await assert.rejects(decodeProject(encodeProject({ ...state, tools })))
}
console.log(
  'Coincident points kept in place, labels separated at five widths, project round-trip and malformed groups OK',
)

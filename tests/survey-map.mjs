import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { launch, index, monitor, ready } from './browser.mjs'

// Derive expected record IDs independently from the raw Survey, including
// records which lack a Y value. Counts alone can hide misclassified hybrids.
const raw = JSON.parse(readFileSync('data/survey.json', 'utf8'))
const ids = raw.map((_, i) => i)
const matching = (predicate) => ids.filter((i) => predicate(raw[i]))
const tags = {
  SS: /single-slope/i,
  SAR: /\bSAR\b/i,
  Pipeline: /pipe/i,
  ΣΔ: /SDCT|SDSC|SDDT/,
  Flash: /flash/i,
  VCO: /VCO/,
  TI: /\bTI\b/,
  Folding: /folding/i,
  'Two-Step': /two-step/i,
  'Time-based': /time-based/i,
  Incremental: /incremental/i,
  Subranging: /subranging/i,
  Algorithmic: /algorithmic/i,
}
const matches = (tag, p) => tags[tag].test(p.arch)
const ss = matching((p) => matches('SS', p))
assert.equal(ss.length, 5)
const browser = await launch()
const errors = []
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 920 },
    offline: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  p.setDefaultTimeout(6000)
  monitor(p, errors)
  p.on('request', (req) => {
    if (/^https?:/i.test(req.url())) errors.push(req.url())
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const field = (name) => p.getByLabel(name, { exact: true })
  const set = (label, value) => field(label).selectOption(value)
  const put = (label, value) => field(label).fill(String(value))
  const choose = (label) => set('筛选架构', { label })
  const go = async (id) => {
    await p.evaluate((id) => (location.hash = id), id)
    await p.locator('main[data-page="' + id + '"]').waitFor()
    await ready(p)
  }
  const dots = (group) => p.locator('.scatter .map-' + group + ' circle[data-record]')
  const included = async (group) => dots(group).evaluateAll((ns) => ns.map((n) => Number(n.dataset.record)))
  const positions = () =>
    p
      .locator('.scatter circle[data-record]')
      .evaluateAll((ns) =>
        Object.fromEntries(ns.map((n) => [n.dataset.record, [n.getAttribute('cx'), n.getAttribute('cy')]])),
      )
  const verify = async (expected, axis = 'sndr') => {
    const visible = ids.filter((i) => raw[i][axis] !== null)
    const lit = visible.filter((i) => expected.includes(i))
    assert.deepEqual(await included('lit'), lit, 'highlighted ' + axis)
    assert.deepEqual(
      await included('muted'),
      visible.filter((i) => !expected.includes(i)),
      'background ' + axis,
    )
    assert.deepEqual(await p.locator('.map-stats b').allTextContents(), [
      String(expected.length),
      String(lit.length),
    ])
    assert.equal(Number(await p.locator('.paper-list h3 span').innerText()), expected.length)
    assert.equal(await p.locator('.paper-list tbody tr').count(), Math.min(expected.length, 10))
    assert.equal(await button('导出 CSV').isEnabled(), expected.length > 0)
    assert.equal(await p.locator('.scatter-empty').isVisible(), lit.length === 0)
  }
  await p.goto(index + '#map')
  await ready(p)
  await verify(ids)
  assert.equal(await dots('lit').count(), 693)
  const initial = await positions()
  for (const [name, pattern] of Object.entries(tags)) {
    await choose(name)
    assert.equal(await button(name).getAttribute('aria-pressed'), 'true')
    await verify(matching((p) => pattern.test(p.arch)))
  }
  await choose('其他')
  await verify(matching((p) => Object.values(tags).every((re) => !re.test(p.arch))))
  await choose('NS-SAR')
  assert.equal(await p.locator('.paper-list h3 span').textContent(), '43')
  await click('全部')
  await click('SS')
  await verify(ss)
  assert.equal(await dots('lit').count(), 4)
  assert.deepEqual(await positions(), initial)
  assert.match(await p.locator('.map-stats').innerText(), /1 条缺少 SNDR HF/)
  const muted = await dots('muted')
    .first()
    .evaluate((n) => [getComputedStyle(n).pointerEvents, Number(getComputedStyle(n.parentNode).opacity)])
  assert.equal(muted[0], 'none')
  assert.ok(muted[1] > 0 && muted[1] < 0.5)
  const first = dots('lit').first()
  await first.hover()
  const tip = await p.locator('.scatter-tip').innerText()
  assert.match(tip, /42 GS\/s/)
  assert.match(tip, /21 GHz/)
  await first.click()
  assert.equal(await p.locator('dialog .paper-detail h2').innerText(), raw[ss[0]].title)
  await p.keyboard.press('Escape')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  for (const axis of ['power', 'walden', 'schreier', 'sndr']) {
    await set('纵轴', axis)
    await verify(ss, axis)
  }
  await click('采样率')
  assert.notDeepEqual(await positions(), initial)
  assert.ok(await p.locator('.scatter svg').getByText('采样速度 (S/s · 对数)').isVisible())
  await click('带宽')
  assert.deepEqual(await positions(), initial)
  console.log('Survey tags, stable chart, muted dots, source details, both X axes and all Y metrics OK')

  await click('SAR')
  await verify(matching((p) => matches('SS', p) || matches('SAR', p)))
  await set('类型匹配方式', 'all')
  const hybrid = ss.filter((i) => matches('SAR', raw[i]))
  assert.equal(hybrid.length, 3)
  await verify(hybrid)
  await click('全部')
  await click('SAR')
  await click('Pipeline')
  assert.equal(await field('类型匹配方式').inputValue(), 'any')
  await verify(matching((p) => matches('SAR', p) || matches('Pipeline', p)))
  await set('类型匹配方式', 'all')
  await verify(matching((p) => matches('SAR', p) && matches('Pipeline', p)))
  await choose('SS')
  assert.equal(await field('类型匹配方式').count(), 0)
  await set('采样速度范围', { label: '10–100 MS/s' })
  await set('信号带宽范围', { label: '自定义' })
  await put('信号带宽下限', 10)
  await put('信号带宽上限', 50)
  await verify(hybrid)
  assert.equal(await p.locator('.map-band').count(), 1)
  // Exact membership and unchanged units in the export, including absent SNDR.
  const [download] = await Promise.all([p.waitForEvent('download'), click('导出 CSV')])
  assert.equal(await download.failure(), null)
  const csv = readFileSync(await download.path(), 'utf8')
    .trim()
    .split(/\r?\n/)
  assert.equal(csv.length, 4)
  for (const [i, key] of hybrid.entries()) {
    const record = raw[key]
    assert.ok(csv[i + 1].includes('"' + record.doi + '"'))
    assert.ok(
      csv[i + 1].includes(
        [record.arch, record.bw, record.fs, record.osr, record.sndr]
          .map((x) => '"' + (x ?? '') + '"')
          .join(','),
      ),
    )
  }
  await set('排序', { label: '采样速度从高到低' })
  const speeds = () => p.locator('.paper-list td[data-label=采样速度]').allTextContents()
  assert.deepEqual(await speeds(), ['100 MS/s', '30 MS/s', '24 MS/s'])
  await set('采样速度单位', { label: 'GS/s' })
  await set('信号带宽单位', { label: 'kHz' })
  assert.equal(await field('采样速度上限').inputValue(), '0.1')
  assert.equal(await field('信号带宽下限').inputValue(), '10000')
  await verify(hybrid)
  await put('采样速度下限', '0.024')
  await put('采样速度上限', '0.024')
  const missing = ss.filter((i) => raw[i].sndr === null)
  await verify(missing)
  assert.match(await p.locator('.scatter-empty').innerText(), /切换纵轴/)
  await set('纵轴', 'power')
  await verify(missing, 'power')
  await put('采样速度下限', '0.03')
  await verify([], 'power')
  assert.match(await p.getByRole('alert').innerText(), /下限不能高于上限/)
  for (const bad of ['-1', 'NaN', '1e500', '1.2.3']) {
    await put('采样速度下限', bad)
    assert.equal(await field('采样速度下限').getAttribute('aria-invalid'), 'true')
    await verify([], 'power')
  }
  await put('采样速度下限', '')
  await verify(missing, 'power')
  await click('重置')
  await verify(ids, 'power')
  await set('纵轴', 'sndr')
  await click('ΣΔ')
  await set('采样速度范围', { label: '10–100 MS/s' })
  await put('信号带宽下限', '0.01')
  await put('信号带宽上限', '1')
  const over = matching(
    (p) => matches('ΣΔ', p) && p.fs >= 10e6 && p.fs <= 100e6 && p.bw >= 1e4 && p.bw <= 1e6,
  )
  assert.equal(over.length, 42)
  await verify(over)
  await click('下一页')
  await set('筛选会议', 'VLSI')
  await set('筛选年份', '2024')
  const hits = over.filter((i) => raw[i].venue === 'VLSI' && raw[i].year >= 2024)
  await verify(hits)
  assert.equal(await p.locator('.paper-title').first().innerText(), raw[hits[0]].title)
  await put('搜索文献', raw[hits[0]].doi || raw[hits[0]].title)
  const exact = hits.filter((i) => (raw[i].doi || raw[i].title) === (raw[hits[0]].doi || raw[hits[0]].title))
  await verify(exact)
  await go('library')
  await go('map')
  await verify(exact)
  await click('重置')
  await put('搜索文献', 'SS')
  await verify(ss)
  await put('搜索文献', 'zz-missing-111')
  await verify([])
  assert.deepEqual(await positions(), initial)
  await click('清除筛选条件')
  await verify(ids)
  console.log(
    'Hybrid AND/OR, closed, open and invalid bounds, unit conversion, OSR, table, CSV and route changes OK',
  )

  await p.locator('.switch-mode').click()
  await p.setViewportSize({ width: 390, height: 844 })
  await ready(p)
  await click('SS')
  await verify(ss)
  const box = await p.locator('.scatter').boundingBox()
  assert.ok(box.y + box.height <= 844)
  await set('采样速度范围', { label: '自定义' })
  await put('采样速度下限', '20')
  await put('采样速度上限', '100')
  await set('信号带宽范围', { label: '自定义' })
  await put('信号带宽上限', '50')
  await verify(hybrid)
  await click('更多')
  await click('TI')
  await click('收起')
  assert.ok(await button('TI').isVisible())
  await set('类型匹配方式', 'all')
  await verify([])
  await click('更多')
  await click('采样率')
  await set('采样速度范围', { label: '100–1000 MS/s' })
  await set('信号带宽范围', { label: '100–1000 kHz' })
  for (const width of [
    320, 340, 360, 375, 390, 425, 480, 610, 680, 768, 900, 901, 1000, 1131, 1170, 1200, 1260, 1366, 1600,
  ]) {
    await p.setViewportSize({ width, height: 840 })
    await ready(p)
    const failures = await p.evaluate(() =>
      [
        ...document.querySelectorAll(
          '.map-filter,.map-panel,.survey-range,.map-keys,.map-axes,.scatter,.paper-list .scroll-table',
        ),
      ]
        .filter((n) => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth + 1)
        .map((n) => n.className),
    )
    assert.deepEqual(failures, [], width + 'px')
    const clipped = await p.locator('.survey-range > .select select').evaluateAll((nodes) => {
      const ctx = document.createElement('canvas').getContext('2d')
      return nodes
        .filter((node) => {
          const style = getComputedStyle(node)
          ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily
          const space = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight)
          return ctx.measureText(node.selectedOptions[0].text).width > space
        })
        .map((node) => node.ariaLabel)
    })
    assert.deepEqual(clipped, [], 'Clipped units at ' + width + 'px')
  }
  await click('重置')
  await verify(ids)
  assert.deepEqual(errors, [])
  console.log('Dark mobile filters and expanded layout OK')
} finally {
  await browser.close()
}

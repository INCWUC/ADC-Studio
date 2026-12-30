import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { index, launch, monitor, ready } from './browser.mjs'
const browser = await launch()
const errors = []
try {
  const p = await browser.newPage({
    offline: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
    viewport: { width: 1440, height: 1050 },
  })
  monitor(p, errors)
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.setDefaultTimeout(10000)
  const button = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const field = (name) => p.getByLabel(name, { exact: true })
  const input = (name, n) => field(name).fill(String(n))
  const go = async (tab) => {
    await p.evaluate((id) => (location.hash = id), tab)
    await p.locator('main[data-page="' + tab + '"]').waitFor()
    await ready(p)
  }
  const target = p.locator('.map-target')
  const chips = p.locator('.point-chip')
  const rows = p.locator('.point-row')
  const badges = p.locator('.point-badge')
  const selected = () => p.locator('.point-chip[aria-pressed=true] i').innerText()
  const take = async (name) => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(name)])
    assert.equal(await file.failure(), null)
    return readFileSync(await file.path())
  }
  const chart = async (name) => {
    await click('导出性能地图')
    return take(name)
  }
  const readState = (file) => JSON.parse(file.subarray(12, 12 + file.readUInt32LE(8))).tools
  const restore = async (file) => {
    await click('工程与模板')
    await field('选择工程文件').setInputFiles({
      name: 'points.adcproj',
      mimeType: 'application/octet-stream',
      buffer: file,
    })
    await click('恢复工程')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await ready(p)
  }
  const layout = async (width, selector) => {
    await p.setViewportSize({ width, height: 820 })
    await ready(p)
    const issues = await p.evaluate((sel) => {
      const bad = []
      if (document.documentElement.scrollWidth > innerWidth + 1) bad.push('page')
      for (const el of document.querySelectorAll(sel)) {
        const r = el.getBoundingClientRect()
        if (!r.width) continue
        if (r.left < -1 || r.right > innerWidth + 1 || el.scrollWidth > el.clientWidth + 2)
          bad.push(el.className + ' ' + Math.round(r.width))
      }
      const marks = [...document.querySelectorAll('.point-badge')].map((n) => n.getBoundingClientRect())
      for (let i = 0; i < marks.length; i++) {
        const a = marks[i]
        for (const b of marks.slice(i + 1)) {
          if (Math.hypot(a.x - b.x, a.y - b.y) < 22) bad.push('overlapping marker labels')
        }
      }
      return bad
    }, selector)
    assert.deepEqual(issues, [], width + ' px')
  }
  await p.goto(index + '#pvt')
  await p.locator('.pvt-figure svg').waitFor()
  const checks = p.locator('.batch-table input[type=checkbox]')
  assert.equal(await checks.count(), 5)
  await click('清空叠加 (3/6)')
  assert.equal(await button('送入性能地图').isEnabled(), false)
  for (const box of await checks.all()) await box.check()
  // A pending change to OSR must not relabel previously measured points.
  await field('批量 OSR').selectOption('2')
  await click('送入性能地图')
  assert.match(await p.locator('.corner-info').innerText(), /带宽 5 MHz/)
  assert.equal(await p.locator('.corner-row').count(), 5)
  await p.getByRole('radio').nth(1).check()
  await input('工况 1 功耗', 0)
  assert.equal(await button('添加到地图').isEnabled(), false)
  await input('工况 1 功耗', 1)
  await input('工况 2 功耗', 0.8)
  await input('工况 3 功耗', 1.5)
  await input('工况 4 功耗', 1.1)
  for (const width of [320, 390, 520, 535, 780, 1440])
    await layout(
      width,
      'dialog[open],.corner-rows,.corner-row,.corner-row label,.corner-info,.corner-head,.corner-mode',
    )
  await click('添加到地图')
  await target.waitFor()
  assert.equal(await chips.count(), 5)
  assert.equal(await selected(), 'B')
  assert.equal(await badges.count(), 5)
  assert.equal(await rows.count(), 5)
  assert.match(await rows.first().innerText(), /TT 1\.8V 27°C/)
  assert.match(await rows.first().innerText(), /\+11\.90 dB/)
  assert.match(await rows.first().innerText(), /1\.25 ×/)
  assert.match(await p.locator('[data-bench=mine]').innerText(), /60\.58 dB/)
  const centers = await p
    .locator('.map-alternative,.map-target')
    .evaluateAll((ns) => ns.map((n) => n.transform.baseVal[0].matrix.e))
  assert.equal(new Set(centers).size, 1)
  await p.locator('[data-design=A]').click()
  assert.equal(await selected(), 'A')
  assert.match(await rows.nth(1).innerText(), /−11\.90 dB|-11\.90 dB/)
  await click('设为基准 C')
  assert.equal(await selected(), 'C')
  await field('纵轴').selectOption('power')
  assert.equal(await badges.count(), 4)
  assert.match(await chips.nth(4).innerText(), /缺功耗/)
  await chips.nth(4).click()
  assert.equal(await target.count(), 0)
  assert.equal(await p.locator('.map-alternative').count(), 4)
  await click('补填功耗')
  await input('设计功耗', 1.2)
  await click('更新设计点')
  await target.waitFor()
  assert.equal(await badges.count(), 5)
  assert.equal(await selected(), 'E')
  const csv = (await take('导出设计 CSV')).toString().trim().split(/\r?\n/)
  assert.equal(csv.length, 6)
  assert.ok(csv[0].includes('Power_over_reference'))
  assert.match(csv[5], /^"E","SF 1.8V 27°C","1","PVT 示例"/)
  assert.ok(csv.every((line) => !line.includes('.csv')))
  assert.ok((await chart('设计对比 · CSV')).toString().trim() === csv.join('\r\n'))
  console.log(
    'Five PVT snapshots, all reference selectors, power entry, missing values, CSV and no raw filenames OK',
  )

  await click('新增设计点')
  await input('设计名称', '=手填 <F> & "x"')
  await input('设计采样率', 1000)
  await input('设计带宽', 250)
  await input('设计 SNDR', 62)
  await input('设计功耗', 3.6)
  await click('添加到地图')
  assert.equal(await chips.count(), 6)
  assert.equal(await button('新增设计点').isDisabled(), true)
  assert.equal(await selected(), 'E')
  assert.equal(await badges.count(), 6)
  await click('放大')
  assert.match(await chips.last().innerText(), /图外/)
  assert.equal(await badges.count(), 5)
  await chips.last().click()
  assert.equal(await selected(), 'F')
  assert.equal(await badges.count(), 1)
  assert.match(await p.locator('.design-name strong').innerText(), /基准 F/)
  await click('总览')
  await field('纵轴').selectOption('sndr')
  await click('采样率')
  const file = (await chart('矢量图 · SVG')).toString()
  assert.match(file, /&lt;F&gt; &amp;/)
  assert.match(file, /基准 F/)
  assert.doesNotMatch(file, /NaN|Infinity|var\(--/)
  assert.equal(
    await p.evaluate(
      (text) => new DOMParser().parseFromString(text, 'image/svg+xml').querySelectorAll('parsererror').length,
      file,
    ),
    0,
  )
  const png = await chart('高清图 · PNG')
  assert.equal(png.readUInt32BE(16), 2240)
  assert.equal(png.readUInt32BE(20), 1576)
  const text = (await take('导出设计 CSV')).toString()
  assert.ok(text.includes('"F","\'=手填 <F> & ""x""","1"'))
  await click('工程与模板')
  const full = await take('保存工程')
  for (const range of Object.values(readState(full)['map-ranges'])) {
    assert.equal(Object.hasOwn(range, 'custom'), false, 'default bounds omit the custom flag')
  }
  const group = readState(full)['map-benchmark']
  assert.equal(group.group.others.length, 5)
  assert.equal(group.group.index, 5)
  await p.getByRole('switch', { name: '精简保存' }).click()
  const compact = await take('保存精简工程')
  assert.equal('map-benchmark' in readState(compact), false)
  await p.keyboard.press('Escape')
  await p.reload()
  await ready(p)
  assert.equal(await chips.count(), 0)
  await restore(full)
  assert.equal(await selected(), 'F')
  assert.equal(await rows.count(), 6)
  assert.equal(await field('纵轴').inputValue(), 'sndr')
  assert.equal((await take('导出设计 CSV')).toString(), text)
  const sel =
    '.point-strip,.point-chip,.point-table,.point-row,.point-number,.design-compare,.design-actions,.map-axes,.design-summary,.map-stats,.scatter,.map-panel'
  for (const width of [
    320, 341, 361, 375, 390, 425, 493, 521, 558, 571, 602, 680, 721, 780, 900, 901, 940, 1034, 1140, 1180,
    1200, 1280, 1366, 1440, 1920,
  ]) {
    await layout(width, sel)
    if (width === 320) {
      const boxes = await rows
        .first()
        .locator('[role=rowheader],.icon-btn')
        .evaluateAll((ns) => ns.map((n) => n.getBoundingClientRect().top))
      assert.ok(Math.abs(boxes[0] - boxes[1]) < 12)
    }
  }
  console.log('Six designs, zoom clipping, annotated figures, full and compact projects, 25 widths OK')

  await field('采样速度下限').fill('1.5')
  await click('工程与模板')
  const custom = await take('保存工程')
  assert.deepEqual(readState(custom)['map-ranges'].fs, { min: '1.5', max: '', unit: 2, custom: true })
  await p.keyboard.press('Escape')
  await click('重置')
  await restore(custom)
  assert.equal(await field('采样速度下限').inputValue(), '1.5')
  assert.equal(await field('采样速度范围').inputValue(), '-1')
  await click('重置')
  await go('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  await click('送入性能地图')
  assert.equal(await button('添加到地图').isEnabled(), false)
  assert.match(await p.getByRole('alert').innerText(), /超过 6 个/)
  await click('替换整组')
  assert.ok(await button('确认替换整组').isEnabled())
  await click('取消')
  await go('map')
  assert.equal(await chips.count(), 6)
  await click('编辑设计 A')
  await click('移除设计点')
  assert.equal(await selected(), 'E')
  assert.match(await p.locator('.design-name strong').innerText(), /手填/)
  await go('fft')
  await click('设计对标')
  await input('设计名称', '追加的 FFT')
  await click('保留并新增')
  await target.waitFor()
  assert.equal(await selected(), 'F')
  assert.equal(await chips.count(), 6)
  assert.match(await chips.last().innerText(), /追加的 FFT/)
  await go('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  await click('送入性能地图')
  await click('替换整组')
  await click('确认替换整组')
  await target.waitFor()
  assert.equal(await chips.count(), 5)
  assert.equal(await selected(), 'A')
  await restore(compact)
  assert.equal(await chips.count(), 0)
  assert.equal(await target.count(), 0)
  assert.equal(await rows.count(), 0)
  assert.deepEqual(errors, [])
  console.log('Safe limit, cancel, deletion, FFT append, explicit PVT replacement and compact restore OK')
} finally {
  await browser.close()
}

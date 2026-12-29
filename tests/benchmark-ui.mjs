import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { launch, index, monitor, ready } from './browser.mjs'
const survey = JSON.parse(readFileSync('data/survey.json', 'utf8'))
const browser = await launch()
const errors = []
try {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 950 },
    offline: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  monitor(p, errors)
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.setDefaultTimeout(8000)
  const field = (name) => p.getByLabel(name, { exact: true })
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const select = (name, label) => field(name).selectOption({ label })
  const click = (name) => btn(name).click()
  const put = (name, value) => field(name).fill(String(value))
  const stat = (key) => p.locator('[data-bench="' + key + '"] b').innerText()
  const goto = async (page) => {
    await p.evaluate((page) => (location.hash = page), page)
    await p.locator('main[data-page="' + page + '"]').waitFor()
    await ready(p)
  }
  const counts = async (all, valid) => {
    assert.deepEqual(await p.locator('.map-stats b').allTextContents(), [all, valid].map(String))
    assert.equal(await p.locator('.map-lit circle').count(), valid)
    assert.equal(Number(await p.locator('.paper-list h3 span').innerText()), all)
  }
  const download = async (name) => {
    const [file] = await Promise.all([p.waitForEvent('download'), click(name)])
    assert.equal(await file.failure(), null)
    return readFileSync(await file.path())
  }
  const plot = async (name) => {
    await click('导出性能地图')
    return download(name)
  }
  const marker = p.locator('.map-target')
  const attach = async (buffer) => {
    await field('选择工程文件').setInputFiles({
      name: 'benchmark.adcproj',
      mimeType: 'application/octet-stream',
      buffer,
    })
    await click('恢复工程')
    await p.locator('dialog').waitFor({ state: 'hidden' })
    await ready(p)
  }
  const manifest = (b) => JSON.parse(b.subarray(12, 12 + b.readUInt32LE(8)))
  await p.goto(index + '#map')
  await ready(p)
  await counts(751, 693)
  await click('我的 ADC')
  assert.equal(await field('设计采样率').inputValue(), '10')
  assert.equal(await field('设计带宽').inputValue(), '5')
  assert.equal(await field('设计功耗').inputValue(), '')
  assert.match(await field('设计 SNDR').inputValue(), /^73\.5666/)
  await click('添加到地图')
  await counts(36, 34)
  assert.equal(await stat('mine'), '73.57 dB')
  assert.equal(await stat('median'), '65.85 dB')
  assert.equal(await stat('delta'), '+7.72 dB')
  assert.equal(await marker.count(), 1)
  assert.equal(await btn('放大').getAttribute('aria-pressed'), 'true')
  assert.equal((await p.locator('.scatter .map-muted circle').count()) < 660, true)
  await click('相近')
  await counts(36, 34)
  assert.equal(await p.locator('.scatter .map-muted circle').count(), 659)
  await click('总览')
  await counts(751, 693)
  await click('放大')
  await field('纵轴').selectOption('power')
  assert.equal(await marker.count(), 0)
  await click('补填功耗')
  await put('设计功耗', '1')
  await select('设计功耗单位', 'µW')
  assert.equal(await field('设计功耗').inputValue(), '1000')
  await click('取消')
  assert.equal(await marker.count(), 0)
  await click('补填功耗')
  for (const [k, v, good] of [
    ['设计带宽', '5.0001', 5],
    ['设计带宽', 0, 5],
    ['设计采样率', '-10', 10],
    ['设计 SNDR', '1e500', 74],
    ['设计功耗', 0, 1],
    ['设计功耗', 'NaN', 1],
    ['设计名称', ' ', '手动工作点'],
  ]) {
    await put(k, v)
    assert.equal(await btn('更新设计点').isDisabled(), true, k)
    assert.ok(await p.locator('.design-error').isVisible())
    await put(k, good)
  }
  await click('读取当前 FFT')
  assert.equal(await field('设计功耗').inputValue(), '')
  await put('设计名称', '=ADC <X> & "A"')
  await put('设计功耗', '1')
  await put('设计带宽', '1')
  await put('设计 SNDR', '74')
  await select('设计采样率单位', 'GS/s')
  assert.equal(await field('设计采样率').inputValue(), '0.01')
  await select('设计带宽单位', 'kHz')
  assert.equal(await field('设计带宽').inputValue(), '1000')
  await click('更新设计点')
  assert.equal(await stat('mine'), '1 mW')
  assert.equal(await marker.count(), 1)
  await field('纵轴').selectOption('sndr')
  const eligible = survey.filter((t) => t.bw >= 5e5 && t.bw <= 2e6 && t.fs >= 5e6 && t.fs <= 20e6)
  await counts(eligible.length, eligible.filter((t) => t.sndr !== null).length)
  assert.equal(await stat('median'), '84.00 dB')
  assert.equal(await stat('delta'), '-10.00 dB')
  await field('纵轴').selectOption('walden')
  assert.equal(await stat('mine'), '122.07 fJ/step')
  await field('纵轴').selectOption('schreier')
  assert.equal(await stat('mine'), '164.00 dB')
  console.log('Live FFT, units, omitted power, validation, view switching, median and FoMs OK')

  const svg = (await plot('矢量图 · SVG')).toString('utf8')
  assert.doesNotMatch(svg, /var\(--|light-dark\(|NaN|Infinity|<script/i)
  assert.match(svg, /&lt;X&gt; &amp;/)
  assert.match(svg, /Murmann/)
  assert.match(svg, /164.00 dB/)
  const parsed = await p.evaluate((xml) => {
    const root = new DOMParser().parseFromString(xml, 'image/svg+xml')
    return [
      root.querySelectorAll('parsererror').length,
      root.documentElement.tagName,
      root.querySelectorAll('circle').length,
    ]
  }, svg)
  assert.deepEqual(parsed.slice(0, 2), [0, 'svg'])
  assert.ok(parsed[2] >= eligible.length)
  const png = await plot('高清图 · PNG')
  assert.equal(png.toString('ascii', 1, 4), 'PNG')
  assert.equal(png.readUInt32BE(16), 2240)
  assert.equal(png.readUInt32BE(20), 1264)
  const csv = (await plot('相近工况 · CSV')).toString('utf8').trim().split(/\r?\n/)
  assert.equal(csv.length, eligible.length + 2)
  assert.ok(csv[1].includes('"手动输入","\'=ADC <X> & ""A"""'))
  assert.ok(csv[1].includes('"10000000","1000000","","74","0.001","122.0703125","164"'))
  for (const p of eligible)
    assert.ok(csv.some((line) => line.includes('"' + p.venue + '","' + p.year + '","' + p.id + '"')))
  const project = () => click('工程与模板')
  await select('相近工况范围', '5 倍内')
  await click('采样率')
  await click('ΣΔ')
  await field('筛选会议').selectOption('ISSCC')
  await field('筛选年份').selectOption('2010')
  await select('信号带宽范围', '自定义')
  await put('信号带宽上限', 1)
  await put('搜索文献', 'ADC')
  const matches = await p.locator('.map-stats').innerText()
  await project()
  const full = await download('保存工程')
  assert.deepEqual(manifest(full).tools['map-benchmark'].design, {
    name: '=ADC <X> & "A"',
    source: 'manual',
    fs: 1e7,
    bw: 1e6,
    sndr: 74,
    power: 0.001,
    fin: null,
  })
  await p.getByRole('switch', { name: '精简保存' }).click()
  const compact = await download('保存精简工程')
  assert.equal(
    Object.keys(manifest(compact).tools).some((k) => k.startsWith('map-')),
    false,
  )
  await p.keyboard.press('Escape')
  await goto('library')
  await goto('map')
  assert.equal(await p.locator('.map-stats').innerText(), matches)
  await p.reload()
  await ready(p)
  assert.equal(await marker.count(), 0)
  await project()
  await attach(full)
  assert.equal(await marker.count(), 1)
  assert.equal(await field('搜索文献').inputValue(), 'ADC')
  assert.equal(await btn('ΣΔ').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('信号带宽上限').inputValue(), '1')
  assert.equal(await field('相近工况范围').inputValue(), '5')
  assert.equal(await btn('采样率').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('纵轴').inputValue(), 'schreier')
  assert.equal(await p.locator('.map-stats').innerText(), matches)
  console.log('Standalone SVG/PNG, quoted CSV, session and full project restoration OK')

  await click('重置')
  await click('放大')
  await field('相近工况范围').selectOption('1.25')
  await p.locator('.switch-mode').click()
  await click('编辑设计点')
  await put('设计名称', '测试长标签0123456789'.repeat(3).slice(0, 32))
  await click('更新设计点')
  for (const width of [
    320, 350, 360, 375, 390, 425, 466, 492, 520, 580, 623, 700, 760, 900, 901, 952, 1024, 1120, 1166, 1200,
    1320, 1440, 1600,
  ]) {
    await p.setViewportSize({ width, height: 844 })
    await ready(p)
    const issues = await p.evaluate(() => {
      const failures = []
      for (const n of document.querySelectorAll(
        '.map-panel,.map-stats,.design-stat,.peer-controls,.map-axes,.design-summary,.bench-note,.paper-list .scroll-table',
      )) {
        if (n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().right > innerWidth + 1)
          failures.push(n.className)
      }
      for (const n of document.querySelectorAll('.peer-controls select,.map-axes select')) {
        const ctx = document.createElement('canvas').getContext('2d')
        const s = getComputedStyle(n)
        ctx.font = s.fontWeight + ' ' + s.fontSize + ' ' + s.fontFamily
        if (
          ctx.measureText(n.selectedOptions[0].textContent).width >
          n.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)
        )
          failures.push(n.ariaLabel + ' clipped')
      }
      return failures
    })
    assert.deepEqual(issues, [], width + 'px')
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await click('编辑设计点')
  await put('设计名称', '手机设计')
  await click('更新设计点')
  await ready(p)
  assert.ok((await marker.boundingBox()).y < 844)
  await click('编辑设计点')
  await click('移除设计点')
  assert.equal(await marker.count(), 0)
  assert.equal(await field('排序').inputValue(), 'year')
  await counts(751, 749)
  await project()
  await attach(compact)
  await counts(751, 693)
  assert.equal(await marker.count(), 0)
  await p.setViewportSize({ width: 1440, height: 920 })
  await goto('fft')
  await put('采样频率', '12.5')
  assert.ok(await btn('设计对标').isDisabled())
  await click('应用并分析')
  await click('设计对标')
  assert.equal(await field('设计采样率').inputValue(), '12.5')
  assert.equal(await field('设计带宽').inputValue(), '6.25')
  await put('设计名称', '从 FFT 加入')
  await p.setViewportSize({ width: 390, height: 844 })
  await click('添加到地图')
  await marker.waitFor()
  await ready(p)
  assert.ok((await marker.boundingBox()).y < 810)
  await p.setViewportSize({ width: 1440, height: 920 })
  assert.equal(await p.locator('.design-name strong').innerText(), '从 FFT 加入')
  await click('SAR')
  await goto('fft')
  await click('设计对标')
  assert.match(await p.locator('.design-replace').innerText(), /从 FFT 加入/)
  await click('取消')
  await goto('map')
  assert.equal(await p.locator('.design-name strong').innerText(), '从 FFT 加入')
  await goto('fft')
  await click('设计对标')
  await put('设计名称', '替换后的设计')
  await click('替换并查看')
  await marker.waitFor()
  assert.equal(await p.locator('.design-name strong').innerText(), '替换后的设计')
  assert.equal(await btn('SAR').getAttribute('aria-pressed'), 'true')
  console.log('FFT shortcut, unapplied draft, cancellation and replacement preserve architecture filters')
  await goto('fft')
  await click('导入数据')
  await p.locator('.format-example>button:first-child').nth(2).click()
  await p.locator('dialog .capture-inspect:not(.updating) .capture-result').waitFor()
  await click('导入并分析')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await click('设计对标')
  assert.equal(await field('设计采样率').inputValue(), '10')
  assert.match(await field('设计 SNDR').inputValue(), /^73\.8334/)
  await click('替换并查看')
  await marker.waitFor()
  await project()
  const measurement = manifest(await download('保存工程')).tools['map-benchmark'].design
  assert.ok(Math.abs(measurement.sndr - 73.833386) < 1e-6)
  const template = manifest(await download('保存模板'))
  assert.ok(!Object.keys(template.tools).some((k) => k.startsWith('map-')))
  await p.keyboard.press('Escape')
  await click('编辑设计点')
  await put('设计带宽', 1)
  await click('更新设计点')
  await project()
  const changed = manifest(await download('保存工程')).tools['map-benchmark'].design
  assert.equal(changed.sndr, measurement.sndr)
  assert.equal(changed.bw, 1e6)
  assert.equal(changed.source, 'manual')
  console.log('ViVA VCSV input, template privacy and full precision after bandwidth edits OK')
  assert.deepEqual(errors, [])
  console.log('Full to compact reset, narrow dialogs, long names and tablet controls OK')
} finally {
  await browser.close()
}

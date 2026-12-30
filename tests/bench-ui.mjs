import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { launch, index, monitor, ready } from './browser.mjs'
const b = await launch(),
  errs = []
const p = await b.newPage({ viewport: { width: 1440, height: 960 }, offline: true, acceptDownloads: true })
p.setDefaultTimeout(6000)
monitor(p, errs)
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errs.push(r.url())
})
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const field = (name) => p.getByLabel(name, { exact: true })
const nav = async (id) => {
  await p.evaluate((id) => (location.hash = id), id)
  await p.locator('.side-nav .current[href="#' + id + '"]').waitFor({ state: 'attached' })
  await ready(p)
}
const shot = async (name) => {
  await ready(p)
  await p.screenshot({ path: 'test-results/' + name + '.png', style: '.toast {visibility:hidden}' })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1))
}
const download = async (name, f) => {
  const [d] = await Promise.all([p.waitForEvent('download'), click(name)])
  const path = 'test-results/' + f
  await d.saveAs(path)
  return fs.readFile(path)
}
try {
  await p.goto(index + '#linearity')
  await field('拟合方式').selectOption('best')
  await field('激励类型').selectOption('sine')
  await click('INL')
  await shot('Linearity')
  assert.ok((await download('PDF', 'static.pdf')).toString().startsWith('%PDF-1.4'))
  assert.ok((await download('SVG', 'static.svg')).toString().includes('INL (LSB)'))
  assert.ok((await download('PNG', 'static.png')).readUInt32BE(16) > 3000)
  assert.ok((await download('Excel', 'static.xlsx')).length > 100)
  await download('CSV', 'sine.csv')
  await nav('hist')
  assert.equal(await field('激励类型').inputValue(), 'sine')
  await field('激励类型').selectOption('dc')
  await field('噪声单位').selectOption('mV')
  await click('占比')
  await shot('Noise')
  await download('CSV', 'dc.csv')
  await nav('wave')
  await click('EOC 示例')
  await p.getByText(/前次翻转至采样/).waitFor()
  assert.match(await p.locator('.scope-view').innerText(), /38 ns/)
  await field('总线进制').selectOption('16')
  await shot('Scope')
  await click('浅色')
  await click('框选')
  const graph = p.locator('.scope-svg')
  const box = await graph.boundingBox()
  await p.mouse.move(box.x + 200, box.y + 50)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width - 100, box.y + 90, { steps: 4 })
  await p.mouse.up()
  assert.equal(await btn('区间 FFT').isDisabled(), true)
  const csv = (await download('区间 CSV', 'cursor.csv')).toString()
  assert.ok(csv.includes('EOC') && csv.includes('DOUT'))
  await click('分析 DNL / INL')
  await btn('清除选区').waitFor()
  await click('清除选区')
  await nav('wave')
  await click('选中全部')
  await click('区间 FFT')
  await p.waitForFunction(() => location.hash === '#fft')
  assert.ok(Math.abs(parseFloat(await p.locator('[data-metric="sndr"]').innerText()) - 73.83) < 0.02)
  await nav('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  await nav('paper')
  await field('曲线颜色 1').fill('#803126')
  await nav('linearity')
  await field('激励类型').selectOption('sine')
  await click('工程与模板')
  const full = await download('保存工程', 'full.adcproj')
  const template = await download('保存模板', 'template.adcproj')
  const manifest = (file) => JSON.parse(file.subarray(12, 12 + file.readUInt32LE(8)))
  const templateData = manifest(template)
  const original = manifest(full).sources[0]
  assert.equal(templateData.sources.length, 0)
  assert.equal(templateData.active, -1)
  assert.equal(templateData.template.capture.signal, original.capture.signal)
  assert.deepEqual(templateData.template.capture.settings, original.capture.settings)
  assert.deepEqual(templateData.template.params, original.params)
  assert.deepEqual(templateData.template.capture.warnings, [])
  for (const k of [
    'count',
    'start',
    'end',
    'rawCount',
    'minPeriod',
    'maxPeriod',
    'deltaPct',
    'maxGap',
    'near',
  ]) {
    assert.equal(templateData.template.capture[k], 0, k)
  }
  const size = () =>
    p
      .locator('dialog .project-size b')
      .getAttribute('title')
      .then((s) => Number(s.replace(/[^0-9]/g, '')))
  assert.equal(await size(), full.length)
  assert.ok(full.length > template.length * 10)
  await shot('Project')
  await p.getByRole('switch', { name: '精简保存' }).click()
  const slim = await download('保存精简工程', 'v6-compact.adcproj')
  assert.equal(await size(), slim.length)
  assert.ok(slim.length < full.length / 3 && slim.length > template.length)
  console.log(
    'Project size',
    full.length,
    'bytes. Current sampled record and settings',
    slim.length,
    'bytes.',
  )
  await field('选择工程文件').setInputFiles('test-results/v6-compact.adcproj')
  await p.getByText(/^精简工程 · /).waitFor()
  await click('恢复工程')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await nav('fft')
  await btn('导入原始波形').waitFor()
  assert.ok(Math.abs(parseFloat(await p.locator('[data-metric="sndr"]').innerText()) - 73.83) < 0.02)
  await nav('wave')
  await p.locator('.scope-svg').waitFor()
  assert.equal(await p.getByText(/前次翻转至采样/).count(), 0)
  await p.reload()
  await click('工程与模板')
  await field('选择工程文件').setInputFiles('examples/ramp_8bit.csv')
  await p.locator('dialog [role=alert]').waitFor()
  await field('选择工程文件').setInputFiles('test-results/full.adcproj')
  await click('恢复工程')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  assert.equal(await field('激励类型').inputValue(), 'sine')
  assert.equal(await field('拟合方式').inputValue(), 'best')
  await nav('pvt')
  assert.equal(await p.locator('.lab-table tbody tr').count(), 5)
  await p.locator('.pvt-figure svg').waitFor()
  await nav('paper')
  assert.equal(await field('曲线颜色 1').inputValue(), '#803126')
  await nav('wave')
  await p.getByText(/前次翻转至采样/).waitFor()
  assert.equal(await field('总线进制').inputValue(), '16')
  await click('工程与模板')
  await field('选择工程文件').setInputFiles('test-results/template.adcproj')
  await btn('选择波形并应用模板').waitFor()
  await field('选择替换波形').setInputFiles('examples/ramp_8bit.csv')
  await p.locator('dialog [role=alert]').waitFor()
  await field('选择替换波形').setInputFiles('examples/SAR_EOC_settling.csv')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await p.setViewportSize({ width: 390, height: 844 })
  await nav('wave')
  await p.getByText(/前次翻转至采样/).waitFor()
  await shot('Scope-mobile')
  await nav('hist')
  await shot('Density-mobile')
  assert.deepEqual(errs, [])
  console.log(
    'Static plots, DC, scope cursors, FFT, offline project + PVT, template mismatch and replacement OK',
  )
} catch (e) {
  console.log(p.url(), (await p.locator('dialog').allInnerTexts()).join('').slice(-500))
  await shot('bench-failure')
  throw e
} finally {
  await b.close()
}

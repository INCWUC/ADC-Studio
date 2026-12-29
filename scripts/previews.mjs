import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { launch, index, ready, monitor } from '../tests/browser.mjs'

// Render the packaged app with its own examples. Don't leave a partial gallery if a step fails.
const browser = await launch()
const shots = new Map()
const errors = []
// Show the full navigation on the front page and use the built-in collapsed rail for detail views.
const desktop = { width: 1216, height: 910 }
const phone = { width: 390, height: 844 }
try {
  const page = await browser.newPage({
    viewport: desktop,
    reducedMotion: 'reduce',
    offline: true,
    deviceScaleFactor: 1,
  })
  page.setDefaultTimeout(10000)
  monitor(page, errors)
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const find = (selector) => page.locator(selector)
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const option = (label, value) => page.getByLabel(label, { exact: true }).selectOption(value)
  const theme = async (mode) => {
    if ((await find('html').getAttribute('data-theme')) !== mode) await find('.switch-mode').click()
    await find('html[data-theme="' + mode + '"]').waitFor()
  }
  const go = async (id, mode = 'light', size = desktop) => {
    await page.setViewportSize(size)
    await page.evaluate((id) => (location.hash = id), id)
    await find('main[data-page="' + id + '"]').waitFor()
    await theme(mode)
    await ready(page)
  }
  const save = async (name, focus) => {
    await page.mouse.move(1, 1)
    await ready(page)
    const dialog = focus === 'dialog'
    if (!dialog) {
      await page.evaluate((selector) => {
        const target = selector ? document.querySelector(selector) : null
        const offset = document.querySelector('.top').getBoundingClientRect().height + 14
        window.scrollTo({
          top: target ? window.scrollY + target.getBoundingClientRect().y - offset : 0,
          behavior: 'instant',
        })
      }, focus)
      await ready(page)
    }
    let clip
    const { width, height } = page.viewportSize()
    if (dialog && width > 600) {
      const r = await find('dialog[open]').boundingBox()
      const x = Math.max(0, Math.floor(r.x) - 28),
        y = Math.max(0, Math.floor(r.y) - 28)
      clip = { x, y, width: Math.min(width - x * 2, width), height: Math.min(height - y * 2, height) }
    }
    if (focus === '.design-compare') {
      const r = await find(focus).boundingBox()
      clip = {
        x: Math.floor(r.x) - 12,
        y: Math.floor(r.y) - 12,
        width: Math.ceil(r.width) + 24,
        height: Math.ceil(r.height) + 24,
      }
    }
    const path = (name === 'ADC-Studio-Preview' ? '' : 'previews/') + name + '.png'
    assert.ok(!shots.has(path))
    const png = await page.screenshot({
      type: 'png',
      animations: 'disabled',
      fullPage: name === 'Diagnosis' || name === 'PVT',
      clip,
      style: '.toast,.tip-pop{visibility:hidden}',
    })
    shots.set(path, png)
    console.log(name, png.length)
  }
  const viva = async () => {
    await find('.format-example>button:first-child').nth(2).click()
    await find('dialog .capture-inspect:not(.updating) .capture-result').waitFor()
  }
  const accept = async () => {
    await click('导入并分析')
    await find('dialog').waitFor({ state: 'hidden' })
    await ready(page)
    assert.equal(parseFloat(await find('[data-metric=sndr]').innerText()), 73.83)
  }

  await page.goto(index + '#fft')
  await go('fft', 'light', { width: 1500, height: 950 })
  await save('ADC-Studio-Preview')
  await click('使用说明')
  await find('dialog[open] .manual').waitFor()
  await save('Manual', 'dialog')
  await page.keyboard.press('Escape')
  await find('dialog[open]').waitFor({ state: 'hidden' })
  await go('fft', 'dark', phone)
  await save('Mobile')
  await click('导入数据')
  await viva()
  await click('查看预览')
  await save('Cadence-Mobile', 'dialog')
  await page.keyboard.press('Escape')
  await go('fft', 'light', { width: 1366, height: 1000 })
  await click('导入数据')
  await save('Formats', 'dialog')
  await viva()
  await save('Cadence', 'dialog')
  await accept()
  await click('切换侧栏')
  await page.setViewportSize(desktop)
  await save('FFT')
  await click('工程与模板')
  await save('Project', 'dialog')
  await page.keyboard.press('Escape')

  await find('.source-name').click()
  await find('.datasets .pop-menu button').filter({ hasText: 'SAR_ADC_SS_85C' }).click()
  await click('智能诊断')
  await page.getByText('二次谐波突出', { exact: true }).waitFor()
  await page.setViewportSize({ ...desktop, height: 1330 })
  await save('Diagnosis')
  await go('delay')
  await button('应用推荐延时').waitFor()
  await save('Delay')
  await page.setViewportSize(phone)
  await save('Delay-mobile', '.lab-chart')
  await go('pvt', 'dark', { width: 1290, height: 1740 })
  await find('.pvt-figure svg').waitFor()
  await save('PVT')
  await click('送入论文绘图')
  await find('.paper-sheet svg').waitFor()
  await click('IEEE 双栏')
  await page.getByRole('switch', { name: '带内局部放大' }).click()
  await page.setViewportSize(desktop)
  await save('PaperStudio')

  await page.reload()
  await go('linearity')
  await option('拟合方式', 'best')
  await option('激励类型', 'sine')
  await click('INL')
  await save('Linearity')
  await go('hist', 'dark')
  await option('激励类型', 'dc')
  await option('噪声单位', 'mV')
  await click('占比')
  await save('Noise')
  await go('wave')
  await click('EOC 示例')
  await page.getByText(/前次翻转至采样/).waitFor()
  await option('总线进制', '16')
  await save('Scope')
  await page.setViewportSize(phone)
  await save('Scope-mobile', '.scope-box')

  await go('cdac', 'dark', { width: 1290, height: 910 })
  await save('SAR-Array')
  await go('sar', 'light', { ...desktop, height: 926 })
  for (let i = 0; i < 5; i++) await click('下一步')
  await save('SAR-Trials')
  await go('switching')
  await save('SAR-Switching')
  await go('redundancy', 'dark')
  await save('SAR-Redundancy')
  await go('calibration')
  await save('SAR-Calibration')
  await go('yield')
  await click('运行 64 次 Monte Carlo')
  await page.getByText(/抽样完成/).waitFor()
  await save('SAR-Yield')
  await go('ntf', 'dark')
  await save('NTF')
  await go('sweep')
  await button('导出 99 点').waitFor()
  await save('Sweep')
  await go('map', 'dark', { width: 1366, height: 846 })
  await click('切换侧栏')
  await click('ΣΔ')
  await option('采样速度范围', { label: '10–100 MS/s' })
  await page.getByLabel('信号带宽下限', { exact: true }).fill('0.01')
  await page.getByLabel('信号带宽上限', { exact: true }).fill('1')
  await find('.map-panel h3').click()
  assert.equal(await find('.map-lit circle').count(), 35)
  await save('Map')
  await click('重置')
  await go('map', 'light', phone)
  await click('SS')
  assert.equal(await find('.map-lit circle').count(), 4)
  await save('Map-SS')
  await page.reload()
  await go('fft', 'dark', { width: 1440, height: 960 })
  await click('设计对标')
  await click('添加到地图')
  await find('.map-target').waitFor()
  assert.equal(await find('.map-lit circle').count(), 34)
  assert.equal(await find('[data-bench=median] b').innerText(), '65.85 dB')
  await save('Benchmark')
  await page.reload()
  await go('pvt', 'light', { width: 1440, height: 1080 })
  await find('.pvt-figure svg').waitFor()
  const picks = find('.batch-table input[type=checkbox]')
  await picks.nth(3).check()
  await picks.nth(4).check()
  await click('送入性能地图')
  const samplePower = ['1', '0.8', '1.5', '1.1', '1.2']
  for (const [i, mw] of samplePower.entries())
    await page.getByLabel('工况 ' + (i + 1) + ' 功耗', { exact: true }).fill(mw)
  await click('添加到地图')
  await find('.design-compare').waitFor()
  assert.equal(await find('.point-badge').count(), 5)
  await save('PVT-Map')
  await click('设为基准 B')
  await theme('dark')
  await page.setViewportSize({ width: 1366, height: 620 })
  assert.match(await find('.point-row').first().innerText(), /\+11\.90 dB/)
  await save('Designs', '.design-compare')
  assert.equal(shots.size, 30)
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
const bytes = Array.from(shots.values()).reduce((sum, buf) => sum + buf.length, 0)
if (!process.argv.includes('--check')) {
  await mkdir('previews', { recursive: true })
  for (const [path, png] of shots) await writeFile(path, png)
}
console.log('Rendered ' + shots.size + ' previews, ' + bytes + ' bytes')

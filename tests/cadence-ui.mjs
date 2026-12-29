import { launch, index, ready, monitor } from './browser.mjs'
import { strict as assert } from 'node:assert'
import fs from 'node:fs/promises'
const browser = await launch(),
  errs = [],
  external = []
const ctx = await browser.newContext({
  offline: true,
  acceptDownloads: true,
  reducedMotion: 'reduce',
  viewport: { width: 1440, height: 900 },
})
const p = await ctx.newPage()
p.setDefaultTimeout(7200)
monitor(p, errs)
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) external.push(r.url())
})
const byLabel = (l) => p.getByLabel(l, { exact: true })
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = async (name) => btn(name).click()
const input = async (name, txt) => {
  await byLabel(name).fill(String(txt))
  await byLabel(name).press('Tab')
}
const option = async (name, s) => byLabel(name).selectOption(String(s))
const metric = (k) => p.locator('[data-metric="' + k + '"]').evaluate((el) => parseFloat(el.innerText))
const shot = async (name, fullPage = false) => {
  await p.mouse.move(1, 1)
  await ready(p)
  await p.screenshot({ path: 'test-results/' + name + '.png', fullPage })
}
const preview = async () => {
  await p.locator('dialog .capture-inspect:not(.updating) .capture-result').waitFor()
  await ready(p)
}
const accept = async () => {
  await preview()
  await click('导入并分析')
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await ready(p)
}
async function load(name, fmt = 'auto') {
  await click('导入数据')
  await option('文件格式', fmt)
  await p.locator('dialog input[type="file"]').setInputFiles(name)
  await p.locator('.filedrop.loaded').waitFor()
}
async function download(doClick, file) {
  const [d] = await Promise.all([p.waitForEvent('download'), doClick()])
  const path = 'test-results/' + (file || d.suggestedFilename())
  await d.saveAs(path)
  assert.equal(await d.failure(), null)
  return fs.readFile(path, 'utf8')
}
const sample = (name) => ({ name: 'vary.csv', mimeType: 'text/csv', buffer: Buffer.from(name) })
try {
  await p.goto(index)
  await ready(p)
  await click('导入数据')
  await shot('cadence-start')
  assert.ok(
    (await download(() => click('下载 ViVA VCSV 示例'), 'output-example.vcsv')).startsWith(';Version'),
  )
  await p.locator('.format-example>button:first-child').nth(2).click()
  await preview()
  assert.equal(await byLabel('文件格式').inputValue(), 'vcsv')
  assert.equal(await byLabel('信号格式').inputValue(), 'bits')
  assert.equal(await byLabel('码字位宽').inputValue(), '12')
  const previousClock = await byLabel('时钟信号').inputValue()
  await option('时钟信号', -1)
  await p
    .locator('dialog')
    .getByText(/请选择 CLK 或 EOC/)
    .first()
    .waitFor()
  await option('时钟信号', previousClock)
  await preview()
  await shot('cadence-preview')
  await p.locator('.map-bits button.plain').click()
  assert.equal(await byLabel('D11 位信号').inputValue(), '15')
  assert.equal(await byLabel('D0 位信号').inputValue(), '1')
  await option('D0 位信号', 15)
  await p.locator('[role=alert]').waitFor()
  assert.equal(await btn('导入并分析').isDisabled(), true)
  await option('D0 位信号', 1)
  await accept()
  assert.equal(await metric('sndr'), 73.83)
  await p.locator('.toast').waitFor({ state: 'hidden', timeout: 5500 })
  await shot('cadence-fft', true)
  await click('重新取样')
  await preview()
  await option('触发方向', 1)
  await input('采样延时', '-2')
  await preview()
  await accept()
  assert.equal(await metric('sndr'), 73.83)
  await click('导出')
  const text = await download(() => click('采样数据 · CSV'), 'timed_samples.csv')
  assert.ok(text.includes('time_s,normalized,offset_binary_code,input_code'))
  const original = (await fs.readFile('examples/Spectre_12bit.csv', 'utf8'))
    .trim()
    .split('\n')
    .slice(1)
    .map((r) => +r.split(',')[1])
  assert.deepEqual(
    text
      .trim()
      .split('\n')
      .slice(1)
      .map((r) => +r.split(',')[3]),
    original,
  )
  await click('导出')
  const busReport = await download(() => click('分析报告 · HTML'), 'cadence-report.html')
  assert.ok(busReport.includes('判决阈值 0.6 V'))
  assert.ok(busReport.includes('/DOUT&lt;11&gt; · /DOUT&lt;10&gt;'))
  assert.ok(busReport.includes('下降沿') && busReport.includes('延时 -2 ns'))
  assert.ok(Math.abs(+text.split('\n')[1].split(',')[0] - 48e-9) < 1e-18)
  await p.locator('.strip-title').click()
  assert.ok((await p.locator('.capture-strip').innerText()).includes('下降沿'))
  await btn('重新取样').click()
  await preview()
  assert.equal(await byLabel('采样延时').inputValue(), '-2')
  assert.equal(await byLabel('触发方向').inputValue(), '1')
  await click('取消')
  console.log('Offline example, auto bit order, collision handling, edge/phase resample and timestamps OK')
  await load('examples/ViVA_Differential.csv')
  await preview()
  assert.equal(await byLabel('信号格式').inputValue(), 'diff')
  assert.ok((await p.locator('.capture .filedrop.loaded small').innerText()).includes('ViVA CSV'))
  await option('文件格式', 'spectre')
  await p.locator('dialog [role=alert]').waitFor()
  assert.ok((await p.locator('dialog [role=alert]').innerText()).includes('X/Y'))
  await option('文件格式', 'viva')
  await accept()
  assert.equal(await metric('sndr'), 80)
  assert.equal(await metric('thd'), -80)
  await load('examples/Spectre_12bit.csv', 'spectre')
  await preview()
  await p.getByText('截取时间与 FFT 设置', { exact: true }).click()
  await byLabel('起始时间').pressSequentially('1.22')
  await byLabel('起始时间').press('Tab')
  await input('结束时间', '52.32')
  await preview()
  assert.equal(await p.locator('.capture-kpis b').nth(1).textContent(), '512')
  await input('起始时间', '')
  await input('结束时间', '')
  await input('跳过启动样本', 23)
  await option('导入 FFT 点数', -1)
  await accept()
  assert.equal(await byLabel('FFT 点数').inputValue(), '1001')
  await click('应用七项窗')
  await ready(p)
  assert.equal(await byLabel('窗函数').inputValue(), 'BH7')
  const nonUniform =
    'time_ns,Vout (mV)\n' +
    Array.from({ length: 2501 }, (_, i) => {
      const t = i * 20 + (i % 3 === 0 ? 0 : (i % 3) * 0.25)
      return [t, 250 + 120 * Math.sin((2 * Math.PI * 13 * t) / 10000)].join(',')
    }).join('\n')
  await load(sample(nonUniform))
  await p.locator('[role=alert]').waitFor()
  await click('固定采样率')
  await input('导入采样频率', 10)
  await input('直流中点', 0.25)
  await input('满量程峰值', 0.2)
  await preview()
  await accept()
  assert.equal(await byLabel('采样频率').inputValue(), '10')
  assert.equal(await byLabel('FFT 点数').inputValue(), '256')
  await click('导出')
  const physical = await download(() => click('采样数据 · CSV'), 'check_volts.csv')
  assert.ok(physical.includes('normalized,input_value'))
  assert.equal(+physical.split('\n')[1].split(',')[2], 0.25)
  await load('examples/Spectre_12bit.csv')
  await preview()
  await option('输出编码', '1')
  await accept()
  await click('导出')
  const twos = await download(() => click('采样数据 · CSV'), 'check_twos.csv')
  const codes = twos
    .trim()
    .split('\n')
    .slice(1)
    .map((r) => r.split(',').map(Number))
  assert.equal(codes[0][1], -1)
  assert.deepEqual(
    codes.map((r) => r[3]),
    original,
  )
  assert.deepEqual(
    codes.map((r) => r[2]),
    original.map((x) => x ^ 2048),
  )
  console.log(
    'Time limits, explicit formats, differential reconstruction, exported values and 1001-point FFT OK',
  )
  await p.locator('.source-name').click()
  await p.locator('.datasets .pop-menu button').filter({ hasText: 'SAR_ADC_10MSps' }).click()
  await click('高级设置')
  await option('FFT 点数', -1)
  await input('自定义 FFT 点数', '10001')
  await option('功率平均段数', '4')
  await option('窗函数', 'BH7')
  await option('基波识别', 'manual')
  await input('输入频率', 871.429443359375)
  await input('直流保护点数', 2)
  await p.getByRole('switch', { name: '按带宽设置' }).click()
  await input('分析带宽', '2500')
  await click('取最后一段')
  await click('应用并分析')
  await ready(p)
  assert.equal(await byLabel('起始样本').inputValue(), String(262144 - 4 * 10001))
  assert.ok((await metric('sndr')) > 70)
  await click('功率谱密度')
  assert.equal(await btn('功率谱密度').getAttribute('aria-pressed'), 'true')
  assert.ok(
    (await p.locator('.scope').innerText()).includes('dBFS/Hz') ||
      (await p.locator('.scope').textContent()).includes('dBFS/Hz'),
  )
  await click('杂散排行')
  await click('定位杂散 1')
  await p.getByText(/单击解锁/).waitFor()
  await click('重置视图')
  await click('噪声分析')
  await p.locator('.noise-stats').waitFor()
  assert.ok((await p.locator('.noise-stats').innerText()).includes('4 × 10,001'))
  await click('导出')
  const report = await download(() => click('分析报告 · HTML'), 'custom_report.html')
  assert.ok(report.includes('10,001 点 × 4 段'))
  await click('导出')
  await download(() => click('频谱数据 · CSV'), 'check_spectrum.csv')
  await click('导出')
  await download(() => click('采样数据 · CSV'), 'check_samples.csv')
  await click('导出')
  await click('打开导出中心')
  for (const key of ['Python', 'MATLAB', '分析设置'])
    await download(
      () => p.locator('.export-item').filter({ hasText: key }).first().click(),
      key === 'Python' ? 'check.py' : key === 'MATLAB' ? 'check.m' : 'check.json',
    )
  const out = JSON.parse(await fs.readFile('test-results/check.json', 'utf8'))
  assert.equal(out.params.n, 10001)
  assert.equal(out.params.frames, 4)
  assert.equal(out.params.osr, 2)
  console.log('Averaging, manual fundamental, PSD, custom bandwidth, jump, noise and export OK')

  await p.goto(index + '#fft')
  // Keep the viewport sweep independent from the preceding import scenarios.
  // The full eight-record session is exercised in refine-ui.mjs.
  await p.reload()
  await ready(p)
  for (const [width, height] of [
    [1366, 768],
    [1024, 768],
    [820, 980],
    [390, 844],
    [360, 740],
  ]) {
    await p.setViewportSize({ width, height })
    await click('导入数据')
    if (width === 390) await shot('cadence-entry-mobile')
    await p.locator('.format-example>button:first-child').nth(2).click()
    await preview()
    if ([1366, 390].includes(width)) await shot('cadence-preview-' + width)
    if (width <= 820) {
      await click('查看预览')
      await ready(p)
      await p.locator('.capture-plot').waitFor()
      const previewPos = await p.locator('.capture-plot').boundingBox()
      assert.ok(previewPos.y < height - 100 && previewPos.y + previewPos.height > 0)
      if (width === 390) await shot('cadence-chart-390')
    }
    const overs = await p.locator('dialog').evaluate((el) =>
      Array.from(
        el.querySelectorAll(
          '.dialog-inside,.capture,.capture-grid,.capture-fields,.capture-result,.capture-top,.capture-plot,.capture-panes,.dialog-foot,.capture-inspect,.map-bits',
        ),
      )
        .filter((e) => e.scrollWidth > e.clientWidth + 2)
        .map((e) => [e.className, e.scrollWidth - e.clientWidth]),
    )
    assert.deepEqual(overs, [], String(width) + JSON.stringify(overs))
    await accept()
    assert.equal(await metric('sndr'), 73.83)
    await click('高级设置')
    await option('基波识别', 'manual')
    await click('噪声分析')
    const issue = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    assert.equal(issue, 0, 'overflow at ' + width)
    if ([1366, 390].includes(width)) await shot('cadence-final-' + width, true)
  }
  assert.deepEqual(errs, [])
  assert.deepEqual(external, [])
  console.log('Cadence import and advanced FFT desktop/mobile layout, zero outside requests OK')
} catch (e) {
  await shot('cadence-failed')
  console.log('Page:', p.url(), await p.locator('dialog [role=alert]').allTextContents())
  throw e
} finally {
  await browser.close()
}

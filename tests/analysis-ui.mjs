import { launch, index, ready, monitor } from './browser.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const browser = await launch()
const p = await browser.newPage({
  viewport: { width: 1440, height: 960 },
  offline: true,
  acceptDownloads: true,
  reducedMotion: 'reduce',
})
const errors = []
p.setDefaultTimeout(8000)
monitor(p, errors)
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url())
})
const button = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => button(name).click()
const field = (name) => p.getByLabel(name, { exact: true })
const nav = async (id) => {
  await p.evaluate((id) => (location.hash = id), id)
  await p.locator('.side-nav .current[href="#' + id + '"]').waitFor({ state: 'attached' })
  await ready(p)
}
const shot = async (name) => {
  await ready(p)
  await p.screenshot({
    path: 'test-results/' + name + '.png',
    fullPage: true,
    style: '.toast{visibility:hidden}',
  })
}
const download = async (name, saveAs) => {
  const [file] = await Promise.all([p.waitForEvent('download'), click(name)])
  assert.equal(await file.failure(), null)
  const fileName = 'test-results/' + saveAs
  await file.saveAs(fileName)
  return fs.readFile(fileName)
}
const fit = async () => {
  const overflow = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(overflow <= 1, 'overflow ' + overflow + ' at ' + p.url())
}
try {
  await p.goto(index + '#delay')
  await button('应用推荐延时').waitFor()
  assert.match(await p.locator('.verdict').innerText(), /50 ns/)
  assert.equal(await p.locator('.lab-table tbody tr').count(), 37)
  const csv = await download('导出扫描 CSV', 'sweep.csv')
  assert.ok(csv.toString().includes('73.8333'))
  await shot('Delay')
  await field('截止延时').fill('10')
  await field('截止延时').blur()
  assert.equal(await p.locator('.lab-table').count(), 0)
  await click('开始扫描')
  await p.locator('.verdict.caution').waitFor()
  await field('截止延时').fill('90')
  await click('开始扫描')
  await click('应用推荐延时')
  await p.locator('.capture-strip').waitFor()
  assert.equal(await p.locator('[data-metric=sndr]').evaluate((e) => parseFloat(e.textContent)), 73.83)
  await p.locator('.strip-title').click()
  await p
    .getByText(/延时 50 ns/)
    .first()
    .waitFor()
  await click('智能诊断')
  await p
    .locator('.diagnostics')
    .getByText(/EOC 取样间隔/)
    .waitFor()
  const diag = (await download('导出诊断', 'diagnosis.csv')).toString()
  assert.ok(diag.includes('估算偏移') && diag.includes('EOC'))
  await click('导出')
  assert.ok((await download('分析报告 · HTML', 'lab-report.html')).toString().includes('FFT 智能诊断'))
  await p.locator('.source-name').click()
  await p.locator('.datasets .pop-menu button').filter({ hasText: 'SAR_ADC_SS_85C' }).click()
  await click('智能诊断')
  await p.getByText('二次谐波突出', { exact: true }).waitFor()
  await shot('Diagnosis')
  await p.locator('.finding.warn button').first().click()
  await click('重置视图')
  await p.locator('.source-name').click()
  await p.locator('.datasets .pop-menu button').filter({ hasText: 'NS_SAR_OSR16' }).click()
  await click('智能诊断')
  await p.getByText('噪声谱随频率上升').waitFor()
  console.log('Delay scan, disabled recommendation, resample and diagnosis OK')
  await nav('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  assert.equal(await p.locator('.batch-table tbody tr').count(), 5)
  assert.match(await p.locator('tr.worst').innerText(), /SS_1.62V/)
  assert.equal(await p.locator('.pvt-legend').count(), 3)
  await shot('PVT')
  await field('SNDR 下限').fill('85')
  await field('结果筛选').selectOption('pass')
  assert.equal(await p.locator('.batch-table tbody tr').count(), 0)
  await click('恢复示例门限')
  await field('结果筛选').selectOption('all')
  await field('统计指标').selectOption('enob')
  assert.equal((await download('导出 Excel', 'PVT.xlsx')).subarray(0, 2).toString(), 'PK')
  await click('送入论文绘图')
  await p.locator('.paper-sheet svg').waitFor()
  assert.equal(await p.locator('.trace-key').count(), 3)
  await click('黑白线型')
  await click('IEEE 双栏')
  await p.getByRole('switch', { name: '带内局部放大' }).click()
  await field('图例 1').fill('TT & A')
  await shot('PaperStudio')
  const svg = (await download('矢量 SVG', 'paper.svg')).toString()
  assert.ok(
    svg.includes('TT &amp; A') &&
      svg.includes('181mm') &&
      svg.includes('Zoom') &&
      svg.includes('HD2') &&
      !svg.includes('<image'),
  )
  const pdf = (await download('矢量 PDF', 'paper.pdf')).toString()
  assert.ok(pdf.startsWith('%PDF-1.4') && pdf.includes('/Times-Roman') && !pdf.includes('/Image'))
  const png = await download('高清 PNG', 'paper.png')
  assert.equal(png.readUInt32BE(16), Math.round((181 * 600) / 25.4))
  assert.equal(png.readUInt32BE(20), Math.round((85 * 600) / 25.4))
  assert.equal(png.readUInt32BE(png.indexOf('pHYs') + 4), Math.round(600 / 0.0254))
  await field('纵轴上限').fill('-180')
  assert.ok(await button('矢量 PDF').isDisabled())
  await click('恢复默认设置')
  await click('功率谱密度')
  await p.getByRole('switch', { name: '对数频率轴' }).click()
  assert.match(await p.locator('.paper-sheet svg').textContent(), /PSD/)
  console.log('PVT thresholds, comparison, XLSX, PDF, SVG, PNG metadata OK')
  await nav('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  await field('取样模板').selectOption('auto')
  const wave = await fs.readFile('examples/Spectre_12bit.csv')
  const caseFile = (name, buffer = wave) => ({ name, buffer, mimeType: 'text/csv' })
  await p
    .locator('.batch-load input[type=file]')
    .setInputFiles([
      caseFile('TT_1.8V_27C.csv'),
      caseFile('FF_1.98V_-40C_MC01.csv'),
      caseFile('empty.csv', Buffer.from('')),
    ])
  await click('开始批量分析')
  await p.locator('.pvt-figure svg').waitFor()
  assert.equal(await p.locator('.pvt-legend').count(), 2)
  assert.ok((await download('CSV', 'mixed.csv')).toString().includes('文件为空'))
  await p.setViewportSize({ width: 390, height: 844 })
  await fit()
  await shot('PVT-mobile')
  await click('TT_1.8V_27C.csv')
  await p.locator('.capture-strip').waitFor()
  await nav('delay')
  await click('导入波形')
  await p.locator('dialog input[type=file]').setInputFiles('examples/ViVA_DOUT_EOC.vcsv')
  await click('导入并分析')
  await p.getByText('ViVA_DOUT_EOC.vcsv', { exact: true }).waitFor()
  await click('开始扫描')
  await button('应用推荐延时').waitFor()
  await fit()
  await shot('Delay-mobile')
  await click('应用推荐延时')
  await p.locator('.capture-strip').waitFor()
  await nav('paper')
  await p.locator('.paper-sheet svg').waitFor()
  await fit()
  await shot('Paper-mobile')
  await p.setViewportSize({ width: 1366, height: 900 })
  await p.evaluate(
    (text) => {
      const files = new DataTransfer()
      for (const name of ['TT_1.8V_27C_MC01.vcsv', 'SS_1.62V_125C_MC02.vcsv'])
        files.items.add(new File([text], name))
      document
        .querySelector('main')
        .dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: files }))
    },
    await fs.readFile('examples/ViVA_DOUT_EOC.vcsv', 'utf8'),
  )
  await p
    .locator('.batch-load')
    .getByText(/2 个文件/)
    .waitFor()
  await field('取样模板').selectOption('template')
  await click('开始批量分析')
  await p.locator('.pvt-figure svg').waitFor()
  assert.equal(await p.locator('.pvt-legend').count(), 2)
  const mapped = (await download('CSV', 'mapped.csv')).toString()
  assert.ok(mapped.includes('37.5 ns') && mapped.includes('73.833') && mapped.includes('MC01'))
  await nav('paper')
  await field('曲线颜色 1').fill('#803126')
  assert.ok((await download('矢量 SVG', 'color.svg')).toString().includes('#803126'))
  assert.deepEqual(errors, [])
  console.log('Mixed files, active row, offline mobile import + scan OK')
} catch (e) {
  console.log(await p.locator('.error-text, [role=alert]').allTextContents(), errors)
  await shot('lab-failure')
  throw e
} finally {
  await browser.close()
}

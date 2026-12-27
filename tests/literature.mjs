// Offline library regression test. No ADC, circuit or parameter-sweep tests.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { pathToFileURL } from 'node:url'
import { index, launch, monitor, ready } from './browser.mjs'

const docs = JSON.parse(fs.readFileSync('data/nssar.json', 'utf8'))
const survey = JSON.parse(fs.readFileSync('data/survey.json', 'utf8'))
const snapshots = process.argv[2] !== '--no-snap'
const source = snapshots && process.argv[2] ? pathToFileURL(process.argv[2]).href : index
const dois = docs.map((d) => d.doi?.toLowerCase()).filter(Boolean)
const raw = new Set(survey.map((p) => p.doi.toLowerCase()).filter(Boolean))
assert.equal(new Set(docs.map((d) => d.id)).size, docs.length)
assert.equal(new Set(dois).size, dois.length)
for (const d of docs) {
  assert.ok(d.bib.startsWith('@') && d.bib.includes('{' + d.id + ',') && !d.title.includes('$'), d.id)
  assert.ok(d.contribution || d.reading === '题录', d.id)
  for (const link of [d.url, d.copy].filter(Boolean)) assert.equal(new URL(link).protocol, 'https:')
}
const common = dois.filter((d) => raw.has(d)).length
const corrected = survey.some(
  (p) => p.year === 2023 && p.venue === 'ISSCC' && p.id === '10.7' && p.doi.endsWith('10067687'),
)
const linked = common + Number(corrected && !raw.has('10.1109/isscc42615.2023.10067689'))
const browser = await launch()
const page = await browser.newPage({ viewport: { width: 1440, height: 960 }, offline: true })
page.setDefaultTimeout(5000)
const errs = []
monitor(page, errs)
page.on('request', (req) => {
  if (/^https?:/i.test(req.url())) errs.push(req.url())
})
const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' })
const field = (name) => page.getByLabel(name, { exact: true })
const query = (q) => field('搜索文献').fill(q)
const count = async (n) => assert.equal(await page.locator('.article-list h3 span').innerText(), n + ' 篇')
const csvLines = (s) => s.trim().split(/\r?\n/)
async function download(locator) {
  const [dl] = await Promise.all([page.waitForEvent('download'), locator.click()])
  assert.equal(await dl.failure(), null)
  return fs.readFileSync(await dl.path(), 'utf8')
}
async function checkWidth(width) {
  await page.setViewportSize({ width, height: 844 })
  await ready(page)
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    true,
    'overflow at ' + width,
  )
  assert.equal(
    await page.evaluate(() =>
      [
        ...document.querySelectorAll('dialog,.library-filter,.article-row,.article-toolbar,.article-actions'),
      ].every((el) => el.scrollWidth <= el.clientWidth + 1),
    ),
    true,
    'clipped controls at ' + width,
  )
}
try {
  await page.goto(source + '#library')
  await ready(page)
  await count(docs.length)
  if (snapshots) await page.screenshot({ path: 'test-results/literature-desktop.png' })
  const bib = await download(button('导出 BibTeX'))
  assert.equal(bib.match(/^@\w+\{/gm).length, docs.length)
  for (const d of docs) assert.ok(bib.includes(d.bib), d.id + ' BibTeX')
  const csv = await download(button('导出 CSV'))
  assert.equal(csvLines(csv).length, docs.length + 1)
  assert.equal(
    new Set(
      csvLines(csv)
        .slice(1)
        .map((s) => s.split(',')[0]),
    ).size,
    docs.length,
  )
  for (const [option, total] of Object.entries({
    new: docs.length - linked,
    point: linked,
    meta: docs.filter((d) => d.reading === '题录').length,
    note: docs.filter((d) => d.contribution).length,
    copy: docs.filter((d) => d.copy).length,
    full: docs.filter((d) => d.reading.includes('全文')).length,
    abstract: docs.filter((d) => d.reading === '摘要').length,
  })) {
    await field('阅读与来源').selectOption(option)
    await count(total)
    if (option === 'new') assert.equal(csvLines(await download(button('导出 CSV'))).length, total + 1)
  }
  await button('重置').click()
  await field('收录范围').selectOption('综述与方法')
  await count(docs.filter((d) => d.scope === '综述与方法').length)
  await button('重置').click()
  await field('期刊、会议或机构').selectOption('JSSC')
  await field('出版年份').selectOption('2018')
  await count(docs.filter((d) => d.short === 'JSSC' && d.year === 2018).length)
  await button('重置').click()
  await button('下一页').click()
  assert.match(await page.locator('.article-list .page-nav').innerText(), /11 – 20/)
  await button('EF').click()
  const ef = await download(button('导出 BibTeX'))
  assert.ok(ef.includes('{P0001,'))
  await button('EF').click()
  await query('误差反馈')
  assert.equal(await download(button('导出 BibTeX')), ef)
  await query('https://doi.org/10.1109/JSSC.2018.2871081')
  await count(1)
  await page.locator('.article-row .paper-title').click()
  assert.match(await page.locator('dialog').innerText(), /Shaolan Li/)
  const single = await download(button('BibTeX'))
  assert.equal(single.trim(), docs.find((d) => d.id === 'P0001').bib)
  await page.keyboard.press('Escape')
  await query('P0012')
  assert.match(
    await page.locator('.article-links a').first().getAttribute('href'),
    /^https:\/\/repository\.tudelft\.nl/,
  )
  await query('zzzz-no-such-paper')
  await count(0)
  assert.ok(await button('导出 CSV').isDisabled())
  await button('清除筛选条件').click()
  for (const w of [320, 360, 390, 768, 1024, 1280, 1440]) {
    await checkWidth(w)
    if (snapshots && w === 390) await page.screenshot({ path: 'test-results/literature-mobile.png' })
  }
  await query('ISSCC 2023 10.7')
  await count(1)
  await page.locator('.article-row .paper-title').click()
  if (snapshots) await page.screenshot({ path: 'test-results/literature-detail.png' })
  await button(/查看性能表/).click()
  assert.match(await page.locator('dialog .paper-detail > a').getAttribute('href'), /10067689$/)
  if (corrected) assert.match(await page.locator('dialog .doi-notice').innerText(), /10067687/)
  const pointCSV = await download(button('导出记录'))
  assert.ok(pointCSV.includes('10067689'))
  if (corrected) assert.ok(pointCSV.includes('10067687'))
  await page.locator('dialog .dialog-foot .add-paper').click()
  await button(/查看专题文献/).click()
  assert.match(await page.locator('dialog').innerText(), /P0130/)
  await page.keyboard.press('Escape')
  await button(/^ADC 性能表/).click()
  assert.equal(await field('搜索文献').inputValue(), 'ISSCC 2023 10.7')
  assert.equal(await page.locator('.paper-list tbody tr').count(), 1)
  await query('10067687')
  assert.equal(await page.locator('.paper-list tbody tr').count(), 1)
  assert.match(await page.locator('.paper-list tbody').innerText(), /10\.3/)
  await query('')
  assert.equal(await page.locator('.paper-list h3 span').innerText(), String(survey.length))
  if (snapshots) await page.screenshot({ path: 'test-results/literature-survey.png' })
  await page.locator('.paper-list .add-paper').first().click()
  await page.locator('.library-filter a[href="#compare"]').click()
  assert.equal(await page.locator('.comparison thead th').count(), 3)
  assert.match(await page.locator('.comparison').innerText(), /70\.15/)
  await page.locator('aside a[href="#library"]').click()
  await page.locator('.library-filter').waitFor()
  await checkWidth(360)
  await button(/^NS-SAR 专题/).click()
  await query('P0074')
  await page.locator('.article-row .paper-title').click()
  await checkWidth(360)
  assert.match(await page.locator('dialog').innerText(), /5\.8 GΩ/)
  await page.keyboard.press('Escape')
  assert.deepEqual(errs, [])
  console.log(
    'Offline OK',
    docs.length,
    'publications,',
    common,
    'direct DOI matches,',
    linked,
    'links,',
    survey.length,
    'Survey records, filters, exports, dialogs, comparison, mobile',
  )
} finally {
  await browser.close()
}

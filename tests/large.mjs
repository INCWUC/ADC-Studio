// Optional end-to-end check of streaming import and the largest FFT size.
// A real local File (including a worker transfer) keeps this close to desktop use.
import assert from 'node:assert/strict'
import { open, stat } from 'node:fs/promises'
import { index, launch, monitor, ready } from './browser.mjs'
const N = 2 ** 20,
  filename = 'test-results/million.csv'
const stream = await open(filename, 'w')
try {
  await stream.write('time_ns,DOUT<11:0>\r\n')
  for (let off = 0; off < N; off += 8192) {
    const lines = []
    for (let j = off; j < off + 8192; j++) {
      const x = Math.sin((2 * Math.PI * 91373 * j) / N)
      lines.push(j * 100 + ',' + Math.floor(2048 * (1 + 0.95 * x)))
    }
    await stream.write(lines.join('\r\n') + '\r\n')
  }
} finally {
  await stream.close()
}
const browser = await launch(),
  errors = []
try {
  const context = await browser.newContext({ offline: true, viewport: { width: 1440, height: 900 } })
  const p = await context.newPage()
  monitor(p, errors)
  p.setDefaultTimeout(90000)
  await p.goto(index)
  await ready(p)
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  await click('导入数据')
  const t0 = performance.now()
  await p.locator('dialog input[type="file"]').setInputFiles(filename)
  await p.locator('dialog .capture-result').waitFor()
  const t1 = performance.now()
  assert.equal(await p.getByLabel('码字位宽', { exact: true }).inputValue(), '12')
  const counts = await p.locator('.capture-kpis b').allTextContents()
  assert.deepEqual(counts, ['10 MHz', '1,048,576', '1,048,576'])
  await click('末尾')
  await p.locator('.capture-plot footer').filter({ hasText: '#1,048,575' }).waitFor()
  const last = Math.floor(2048 * (1 + 0.95 * Math.sin((2 * Math.PI * 91373 * (N - 1)) / N)))
  assert.ok((await p.locator('.capture-plot footer').innerText()).includes(last + ' code'))
  const accepted = performance.now()
  await click('导入并分析')
  await p.locator('dialog').waitFor({ state: 'detached' })
  await ready(p)
  const t2 = performance.now()
  const sndr = await p.locator('[data-metric="sndr"]').evaluate((el) => parseFloat(el.innerText))
  assert.ok(sndr > 73.45 && sndr < 73.75, 'SNDR: ' + sndr)
  assert.ok((await p.locator('.scope').textContent()).includes('871.4'))
  await p.locator('.side-nav a[href="#wave"]').click()
  await p.getByText(/前次翻转至采样/).waitFor()
  await click('全览')
  await ready(p)
  assert.ok((await p.locator('.scope-svg path').first().getAttribute('d')).length < 250000)
  await click('选中全部')
  await click('分析 DNL / INL')
  await p.getByLabel('激励类型', { exact: true }).selectOption('sine')
  assert.ok((await p.locator('.density .lab-bar').innerText()).includes('1,048,576'))
  console.log('Million-point time envelope and sine histogram OK')
  await p.locator('.side-nav a[href="#tones"]').click()
  await p.getByLabel('载波数量', { exact: true }).selectOption('1')
  await p.locator('.lab-table tbody').waitFor()
  const multi = await p.locator('.stats').innerText()
  assert.ok(multi.includes(sndr.toFixed(2) + ' dB'), multi)
  await p.locator('.side-nav a[href="#decimate"]').click()
  await p.locator('.tool-main table tbody').waitFor()
  const filtered = await p.locator('.stats').innerText()
  assert.match(filtered, /5 MHz/)
  assert.match(filtered, /524,225/)
  assert.doesNotMatch(filtered, /NaN|undefined|Infinity|—/)
  console.log('Million-point band analysis and 2x FIR:', filtered.replaceAll('\n', ' '))
  assert.deepEqual(errors, [])
  console.log(
    'Offline: ' +
      (await stat(filename)).size +
      ' bytes, ' +
      N +
      ' samples, SNDR ' +
      sndr +
      ' dB. Load + preview ' +
      (t1 - t0).toFixed(0) +
      ' ms, accept + FFT + paint ' +
      (t2 - accepted).toFixed(0) +
      ' ms.',
  )
  const field = (name) => p.getByLabel(name, { exact: true })
  await p.locator('.side-nav a[href="#fft"]').click()
  await field('FFT 点数').selectOption('-1')
  await field('自定义 FFT 点数').fill(String(N - 1))
  await field('自定义 FFT 点数').blur()
  await field('窗函数').selectOption('BH7')
  const odd = performance.now()
  await click('应用并分析')
  await p.locator('.reading').filter({ hasText: '1,048,574' }).waitFor()
  await ready(p)
  const oddTime = performance.now() - odd
  const result = await p.locator('[data-metric="sndr"]').evaluate((el) => parseFloat(el.innerText))
  assert.ok(result > 73.4 && result < 73.9, String(result))
  await field('自定义 FFT 点数').fill('8192')
  await field('自定义 FFT 点数').blur()
  await click('高级设置')
  await field('功率平均段数').selectOption('128')
  await click('应用并分析')
  await p.locator('.frame-strip button').last().waitFor()
  assert.equal(await p.locator('.frame-strip button').count(), 128)
  await click('选择第 128 段')
  assert.match(await p.locator('.frame-read').innerText(), /1,040,384 – 1,048,575/)
  const average = await p.locator('[data-metric="sndr"]').innerText()
  await click('工程与模板')
  await p.getByRole('switch', { name: '精简保存' }).click()
  const [dl] = await Promise.all([p.waitForEvent('download'), click('保存精简工程')])
  const backup = await dl.path()
  const size = (await stat(backup)).size
  assert.ok(size > 16 * N && size < 16 * N + 16384)
  await p.reload()
  await click('工程与模板')
  await field('选择工程文件').setInputFiles(backup)
  await click('恢复工程')
  await p.locator('dialog').waitFor({ state: 'detached' })
  await p.locator('.frame-strip').waitFor()
  assert.equal(await p.locator('.frame-strip button').count(), 128)
  assert.equal(await p.locator('[data-metric="sndr"]').innerText(), average)
  assert.deepEqual(errors, [])
  console.log(
    'Last preview, 1,048,575-point BH7',
    result + ' dB in ' + oddTime.toFixed(0) + ' ms, 128-frame restore from',
    size,
    'bytes OK',
  )
} finally {
  await browser.close()
}

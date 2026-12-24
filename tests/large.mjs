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
  await click('导入并分析')
  await p.locator('dialog').waitFor({ state: 'detached' })
  await ready(p)
  const t2 = performance.now()
  const sndr = await p.locator('[data-metric="sndr"]').evaluate((el) => parseFloat(el.innerText))
  assert.ok(sndr > 73.45 && sndr < 73.75, 'SNDR: ' + sndr)
  assert.ok((await p.locator('.scope').textContent()).includes('871.4'))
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
      (t2 - t1).toFixed(0) +
      ' ms.',
  )
} finally {
  await browser.close()
}

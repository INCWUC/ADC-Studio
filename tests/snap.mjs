import { launch, index, monitor, ready } from './browser.mjs'
const b = await launch()
try {
  const args = process.argv.slice(2)
  for (const item of args) {
    const [, width, height, id = 'fft', full] = item.match(/^(\d+)x(\d+)(?:x([a-z]+?))?(-full)?$/)
    const page = await b.newPage({ viewport: { width: +width, height: +height } })
    monitor(page)
    await page.goto(index + '#' + id)
    await ready(page)
    await page.screenshot({ path: 'test-results/' + item + '.png', fullPage: !!full })
    console.log(item, await page.locator('h1').allTextContents())
    await page.close()
  }
} finally {
  await b.close()
}

import { launch, index, monitor, ready } from './browser.mjs'
import assert from 'node:assert/strict'
const browser = await launch(),
  errs = []
try {
  const page = await browser.newPage()
  monitor(page, errs)
  await page.goto(index)
  await ready(page)
  const routes = await page.locator('.side-nav a').evaluateAll((a) => a.map((i) => i.href.split('#')[1]))
  console.log('Checking', routes.length, 'routes')
  assert.equal(routes.length, 21)
  for (const route of ['delay', 'pvt', 'paper']) assert.ok(routes.includes(route))
  for (const [width, height] of [
    [1440, 900],
    [1366, 768],
    [901, 768],
    [1024, 768],
    [390, 844],
    [360, 740],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height })
    let bad = []
    for (const id of routes) {
      await page.evaluate((id) => (location.hash = id), id)
      await page.waitForFunction(
        (id) => document.querySelector('.side-nav .current')?.hash === '#' + id,
        id,
        { timeout: 5000 },
      )
      await ready(page)
      const issues = await page.evaluate(() => {
        let hits = []
        const content = document.querySelector('.content')
        if (document.documentElement.scrollWidth > innerWidth + 1)
          hits.push('Page overflow ' + (document.documentElement.scrollWidth - innerWidth))
        const all = content.querySelectorAll(
          'div, button,section,header,footer,strong,.card, .scope-plot, .numberbox,svg[role=img]',
        )
        for (const e of all) {
          const b = e.getBoundingClientRect()
          if (b.width == 0 || e.closest('.scroll-table,.cap-scroll,.heat-scroll')) continue
          if (b.right > innerWidth + 1) hits.push(e.tagName + ' ' + e.className + ' off screen')
          if (
            e.clientWidth > 0 &&
            e.scrollWidth > e.clientWidth + 3 &&
            getComputedStyle(e).overflowX === 'visible'
          )
            hits.push(e.tagName + ' ' + e.className + ' overflows ' + (e.scrollWidth - e.clientWidth))
        }
        const text = content.innerText
        if (/NaN|Infinity|undefined/.test(text)) hits.push('invalid value ' + text.slice(0, 70))
        return hits.slice(0, 4)
      })
      if (issues.length) bad.push([id, issues])
      if (process.env.SNAP && [1440, 390].includes(width))
        await page.screenshot({ path: 'test-results/quality-' + width + '-' + id + '.png', fullPage: true })
    }
    console.log(width, JSON.stringify(bad))
    if (bad.length) errs.push(...bad)
  }
} finally {
  await browser.close()
}
assert.deepEqual(errs, [])
console.log('Layout and rendering checks passed')

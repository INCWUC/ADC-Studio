import { launch, index, monitor, ready } from './browser.mjs'
import assert from 'node:assert/strict'
const browser = await launch(),
  errs = []
try {
  const page = await browser.newPage({ offline: true, reducedMotion: 'reduce' })
  monitor(page, errs)
  await page.goto(index)
  await ready(page)
  const routes = await page.locator('.side-nav a').evaluateAll((a) => a.map((i) => i.href.split('#')[1]))
  console.log('Checking', routes.length, 'routes')
  assert.equal(routes.length, 27)
  for (const route of ['delay', 'pvt', 'paper', 'ns', 'error', 'sweep', 'decimate', 'tones'])
    assert.ok(routes.includes(route))
  for (const mode of ['light', 'dark']) {
    if (mode === 'dark') await page.locator('.switch-mode').click()
    await page.locator('html[data-theme=' + mode + ']').waitFor()
    for (const [width, height] of [
      [1920, 1080],
      [1440, 900],
      [1366, 768],
      [1280, 720],
      [901, 768],
      [1024, 768],
      [390, 844],
      [375, 667],
      [320, 700],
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
        if (['ns', 'error', 'decimate'].includes(id)) await page.locator('.content .scope-plot').waitFor()
        if (id === 'pvt') await page.locator('.pvt-figure svg').waitFor()
        if (id === 'sweep') await page.getByRole('button', { name: '导出 99 点', exact: true }).waitFor()
        await ready(page)
        const issues = await page.evaluate(() => {
          let hits = []
          const content = document.querySelector('.content')
          if (document.documentElement.scrollWidth > innerWidth + 1)
            hits.push('Page overflow ' + (document.documentElement.scrollWidth - innerWidth))
          for (const target of document.querySelectorAll(
            '.top,.heat-scroll,.survey-table,.map-keys,.guide,.coherent,.scope-measure,.readings,.numeric' +
              (innerWidth <= 850 ? ',.batch-table .scroll-table' : ''),
          )) {
            if (
              target.clientWidth &&
              (target.scrollWidth > target.clientWidth + 1 ||
                target.getBoundingClientRect().right > innerWidth + 1)
            )
              hits.push(target.className + ' crops content')
          }
          const all = content.querySelectorAll(
            'div, button,section,header,footer,strong,.card, .scope-plot, .numberbox,svg[role=img]',
          )
          for (const e of all) {
            const b = e.getBoundingClientRect()
            if (b.width == 0 || e.closest('.scroll-table,.cap-scroll,.heat-scroll,.sar-scroll')) continue
            if (b.right > innerWidth + 1) hits.push(e.tagName + ' ' + e.className + ' off screen')
            if (
              e.clientWidth > 0 &&
              e.scrollWidth > e.clientWidth + 3 &&
              getComputedStyle(e).overflowX === 'visible'
            )
              hits.push(e.tagName + ' ' + e.className + ' overflows ' + (e.scrollWidth - e.clientWidth))
          }
          // Check stacked cells as well. A container may fit even if its contents do not.
          for (const table of content.querySelectorAll(
            '.readings, .numeric, .scope-measure, .batch-table .scroll-table',
          )) {
            for (const row of Array.from(table.querySelectorAll('tbody tr')).slice(0, 10)) {
              const cells = []
              for (const td of row.children) {
                const b = td.getBoundingClientRect()
                if (!b.width) continue
                if (td.scrollWidth > td.clientWidth + 2) hits.push('cell clips ' + td.innerText)
                if (
                  cells.some(
                    (r) =>
                      Math.min(b.right, r.right) - Math.max(b.left, r.left) > 1 &&
                      Math.min(b.bottom, r.bottom) - Math.max(b.top, r.top) > 1,
                  )
                )
                  hits.push('cell overlap ' + td.innerText)
                cells.push(b)
              }
            }
          }
          // A page can fit the viewport and still draw one tick on top of another.
          for (const svg of content.querySelectorAll('svg:not(.lucide)')) {
            const bounds = svg.getBoundingClientRect()
            if (!bounds.width) continue
            const boxes = []
            for (const label of svg.querySelectorAll('text')) {
              if (label.closest('[data-transient]')) continue
              const box = label.getBoundingClientRect()
              if (!box.width || !label.textContent.trim()) continue
              const outside = Math.max(
                bounds.left - box.left,
                box.right - bounds.right,
                bounds.top - box.top,
                box.bottom - bounds.bottom,
              )
              if (outside > 2.5 && getComputedStyle(svg).overflow !== 'visible')
                hits.push('clipped: ' + label.textContent)
              for (const [other, name] of boxes) {
                const dx = Math.min(box.right, other.right) - Math.max(box.left, other.left)
                const dy = Math.min(box.bottom, other.bottom) - Math.max(box.top, other.top)
                if (dx > 1.5 && dy > 2) hits.push('overlap: ' + label.textContent + ' / ' + name)
              }
              boxes.push([box, label.textContent])
            }
          }
          const text = content.innerText
          if (/NaN|Infinity|undefined/.test(text)) hits.push('invalid value ' + text.slice(0, 70))
          return hits.slice(0, 4)
        })
        if (issues.length) bad.push([id, issues])
        if (mode === 'light' && process.env.SNAP && [1440, 390].includes(width))
          await page.screenshot({ path: 'test-results/quality-' + width + '-' + id + '.png', fullPage: true })
      }
      console.log(mode, width, JSON.stringify(bad))
      if (bad.length) errs.push({ mode, width, bad })
    }
  }
} finally {
  await browser.close()
}
assert.deepEqual(errs, [])
console.log('Layout and rendering checks passed')

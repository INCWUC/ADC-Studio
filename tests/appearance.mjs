import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { launch, index, ready, monitor } from './browser.mjs'

const browser = await launch()
const errors = []
const options = {
  offline: true,
  viewport: { width: 1440, height: 900 },
  colorScheme: 'dark',
  reducedMotion: 'reduce',
}
const observe = (p) => {
  monitor(p, errors)
  p.setDefaultTimeout(6000)
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
}
try {
  const p = await browser.newPage(options)
  observe(p)
  const btn = (name) => p.getByRole('button', { name, exact: true })
  const click = (name) => btn(name).click()
  const close = async () => {
    await p.keyboard.press('Escape')
    await p.locator('dialog[open]').waitFor({ state: 'hidden' })
  }
  const go = async (id) => {
    await p.evaluate((id) => (location.hash = id), id)
    await p.locator('main[data-page="' + id + '"]').waitFor()
    await ready(p)
  }
  const theme = async (mode) => {
    await p.locator('html[data-theme="' + mode + '"]').waitFor()
    assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).colorScheme), mode)
    assert.equal(
      await p.locator('meta[name=theme-color]').getAttribute('content'),
      mode === 'light' ? '#ffffff' : '#0e1524',
    )
  }
  const keys = () => p.evaluate(() => Object.keys(localStorage).sort())
  await p.goto(index + '#fft')
  await ready(p)
  await theme('light')
  assert.deepEqual(await keys(), [])
  const values = () => p.locator('.metrics strong').allTextContents()
  const start = await values()
  assert.equal(start.length, 5)
  const fs = p.locator('.params input[aria-label="采样频率"]')
  await fs.fill('12.5')
  await click('切换至深色外观')
  await theme('dark')
  assert.equal(await fs.inputValue(), '12.5')
  await btn('应用并分析').waitFor()
  assert.deepEqual(await values(), start)
  assert.deepEqual(await keys(), ['adc-appearance'])
  await p.reload()
  await theme('dark')
  assert.notEqual(await fs.inputValue(), '12.5')
  await click('工作台设置')
  await click('跟随系统')
  await theme('dark')
  await p.emulateMedia({ colorScheme: 'light' })
  await theme('light')
  for (const name of ['收起桌面侧栏', '紧凑布局']) await p.getByRole('switch', { name }).click()
  await close()
  await p.reload()
  await p.locator('.shell.collapsed.dense').waitFor()
  await theme('light')
  await p.emulateMedia({ colorScheme: 'dark' })
  await theme('dark')
  assert.deepEqual(await keys(), ['adc-appearance', 'adc-compact', 'adc-dense'])
  console.log('Offline appearance, FFT draft, compact mode, storage and live system colors OK')

  await p.setViewportSize({ width: 1280, height: 640 })
  const lastLink = p.locator('.side-nav a[href="#export"]')
  await lastLink.hover()
  await ready(p)
  const middle = async (element) => {
    const box = await element.boundingBox()
    return box.y + box.height / 2
  }
  const label = lastLink.locator('span')
  assert.ok(Math.abs((await middle(lastLink)) - (await middle(label))) < 2)
  await p.mouse.move(1, 1)
  await lastLink.focus()
  await p.keyboard.press('Shift+Tab')
  await p.keyboard.press('Tab')
  await ready(p)
  assert.ok(Math.abs((await middle(lastLink)) - (await middle(label))) < 2)
  await click('使用指南')
  const chapters = p.locator('.guide nav')
  await p.locator('.help').evaluate((n) => (n.scrollTop = n.scrollHeight))
  await chapters.locator('button:last-child[aria-current]').waitFor()
  await ready(p)
  const rect = await chapters.boundingBox()
  const current = await chapters.locator('[aria-current]').boundingBox()
  assert.ok(current.y >= rect.y - 1 && current.y + current.height <= rect.y + rect.height + 1)
  await close()
  await p.setViewportSize({ width: 390, height: 844 })
  await click('打开导航')
  await btn('关闭菜单').waitFor()
  assert.ok(await btn('关闭菜单').evaluate((n) => n === document.activeElement))
  const scroll = () => p.evaluate(() => scrollY)
  const before = await scroll()
  await p.mouse.move(368, 348)
  await p.mouse.wheel(0, 400)
  await ready(p)
  assert.equal(await scroll(), before)
  await p.locator('aside .brand').click()
  await p.locator('.backdrop').waitFor({ state: 'hidden' })
  assert.ok(await btn('打开导航').evaluate((n) => n === document.activeElement))
  await p.setViewportSize(options.viewport)
  console.log('Collapsed rail labels, guide scroll, phone navigation lock and focus restoration OK')

  await p.keyboard.press('Control+k')
  const search = p.getByRole('combobox', { name: '输入工具名称或关键词' })
  await search.waitFor()
  for (const key of ['ArrowDown', 'Enter']) await search.dispatchEvent('keydown', { key, isComposing: true })
  assert.equal(await search.getAttribute('aria-activedescendant'), 'search-0')
  await search.press('ArrowDown')
  assert.equal(await p.locator('[role=option][aria-selected=true]').getAttribute('id'), 'search-1')
  await search.fill('参数扫描')
  await search.press('Enter')
  await p.locator('main[data-page="sweep"]').waitFor()
  await btn('导出 99 点').waitFor()
  await p.setViewportSize({ width: 320, height: 760 })
  await ready(p)
  assert.ok(await p.locator('.heat-scroll').evaluate((node) => node.scrollWidth <= node.clientWidth + 1))
  await p.locator('.heat-table button').last().click()
  await click('使用指南')
  await p.getByLabel('选择指南章节').selectOption({ label: 'NS-SAR 闭环' })
  const heading = p.getByRole('heading', { name: 'NS-SAR 闭环', exact: true })
  const top = async (item) => (await item.boundingBox()).y
  assert.ok(Math.abs((await top(heading)) - (await top(p.locator('.help')))) < 35)
  await close()

  await go('map')
  const points = () => p.locator('.scatter .map-lit circle').count()
  const all = await points()
  const key = btn('NS-SAR')
  await key.click()
  const filtered = await points()
  assert.ok(filtered > 0 && filtered < all)
  assert.equal(await p.locator('.scatter .map-muted circle').count(), all - filtered)
  assert.equal(await key.getAttribute('aria-pressed'), 'true')
  assert.equal(await p.getByLabel('筛选架构').inputValue(), '1')
  await key.click()
  assert.equal(await points(), all)
  assert.equal(await p.locator('.scatter .map-muted circle').count(), 0)
  assert.ok(await p.locator('.paper-list .scroll-table').evaluate((n) => n.scrollWidth === n.clientWidth))
  console.log('IME-safe keyboard search, guide navigation, heatmap and map legend at 320 px OK')

  await go('cdac')
  await p.getByLabel('差分拓扑').selectOption('3')
  await click('定位到 D9')
  const circuit = async () => {
    await ready(p)
    return p.locator('.sar-scroll').evaluate((host) => {
      const clip = host.getBoundingClientRect()
      return Array.from(host.querySelectorAll('.sar-side')).every((side) => {
        const boxes = Array.from(side.querySelectorAll('.sar-cap,.sar-bridge'), (node) =>
          node.getBoundingClientRect(),
        )
        const chosen = side.querySelector('.chosen').getBoundingClientRect()
        return (
          boxes.length === 15 &&
          boxes.every((b, i) => i === 0 || b.left >= boxes[i - 1].right - 0.5) &&
          chosen.left >= clip.left &&
          chosen.right <= clip.right
        )
      })
    })
  }
  assert.ok(await circuit())
  await p.setViewportSize(options.viewport)
  assert.ok(await circuit())
  console.log('Three-section CDAC, capacitor locator and bridge spacing OK')

  await go('linearity')
  const fill = (sel) =>
    p
      .locator(sel + ' svg > rect')
      .first()
      .evaluate((e) => getComputedStyle(e).fill)
  const panel = await p.evaluate(() => getComputedStyle(document.querySelector('.panel')).backgroundColor)
  assert.equal(await fill('.code-graph'), panel)
  await go('pvt')
  assert.equal(await fill('.pvt-figure'), panel)
  await go('paper')
  assert.equal(await fill('.paper-sheet'), 'rgb(255, 255, 255)')
  await go('wave')
  await p.locator('.scope-box.scope-dark').waitFor()
  await click('浅色')
  assert.equal(await p.locator('.scope-box').evaluate((e) => getComputedStyle(e).colorScheme), 'light')
  await theme('dark')

  await p.setViewportSize({ width: 320, height: 740 })
  const fits = async (selector) => {
    const section = p.locator(selector)
    await section.waitFor()
    assert.ok(
      await section.evaluate((n) => n.scrollWidth <= n.clientWidth + 1),
      selector + ' scrolls horizontally',
    )
    assert.equal(
      await section
        .locator('tbody tr')
        .first()
        .evaluate((n) => getComputedStyle(n).display),
      'grid',
    )
  }
  await click('EOC 示例')
  await p.getByText(/前次翻转至采样/).waitFor()
  await fits('.scope-measure')

  const rail = p.locator('.scope-svg')
  await rail.scrollIntoViewIfNeeded()
  const handles = rail.locator('[data-cursor]')
  const moveB = async (dx) => {
    const chip = await handles.last().boundingBox()
    await p.mouse.move(chip.x + 10, chip.y + 10)
    await p.mouse.down()
    await p.mouse.move(chip.x + 10 + dx, chip.y + 10, { steps: 6 })
    await p.mouse.up()
    await ready(p)
  }
  const separation = async () =>
    handles.evaluateAll((tags) => {
      const [a, b] = tags.map((n) => n.getBoundingClientRect())
      const [start, end] = tags.map(
        (n) =>
          n.parentElement
            .querySelector('path')
            .getPointAtLength(n.parentElement.querySelector('path').getTotalLength())
            .matrixTransform(n.parentElement.getScreenCTM()).x,
      )
      return { gap: b.left - a.right, lines: end - start, start }
    })
  const beforeMove = await separation()
  await moveB(2 - beforeMove.lines)
  const adjacent = await separation()
  assert.ok(adjacent.gap >= 3 && Math.abs(adjacent.lines - 2) < 0.5)
  await moveB(48)
  const apart = await separation()
  assert.ok(Math.abs(apart.start - beforeMove.start) < 0.5 && Math.abs(apart.lines - 50) < 0.5)
  const longName = '顶层测试电路_层级路径_并行总线逐位采样/DOUT<11:0>'
  const record = (await readFile('examples/Spectre_12bit.csv', 'utf8')).replace('/DOUT<11:0>', '/' + longName)
  await click('导入数据')
  await p
    .locator('dialog input[type=file]')
    .first()
    .setInputFiles({ name: 'probe.csv', mimeType: 'text/csv', buffer: Buffer.from(record) })
  await p.locator('dialog .capture-inspect:not(.updating) .capture-result').waitFor()
  await click('导入并分析')
  await p.locator('dialog[open]').waitFor({ state: 'hidden' })
  await go('wave')
  await p
    .locator('.scope-measure')
    .getByText('/' + longName, { exact: true })
    .waitFor()
  assert.equal(await p.locator('.lane-label strong').last().textContent(), 'DOUT<11:0>')
  assert.ok(
    await rail.locator('.lane-label').evaluateAll((labels) => {
      const grid = document.querySelector('.scope-svg .scope-grid').getBoundingClientRect().left
      return labels.every((item) => item.getBoundingClientRect().right < grid - 3)
    }),
  )
  console.log('Separated cursor handles, anchored time lines and long hierarchical channel names OK')

  await go('pvt')
  await p.locator('.pvt-figure svg').waitFor()
  await fits('.batch-table .scroll-table')
  await go('paper')
  const preview = p.locator('.figure-preview'),
    controls = p.locator('.figure-grid .lab-controls')
  assert.ok((await top(preview)) < (await top(controls)))
  await preview.locator('.jump-paper').click()
  await ready(p)
  assert.ok(Math.abs((await top(controls)) - (await p.locator('.top').evaluate((n) => n.offsetHeight))) < 22)
  await click('返回图稿预览')
  await ready(p)
  assert.ok(Math.abs((await top(preview)) - (await p.locator('.top').evaluate((n) => n.offsetHeight))) < 22)
  console.log('Phone cursor values, PVT results and bidirectional paper navigation fit at 320 px')

  await go('fft')
  await fits('.bin-list')
  await click('杂散排行')
  await fits('.bin-list')
  await p.setViewportSize({ width: 375, height: 667 })
  await go('calibration')
  const ticks = await p
    .locator('.sar-lab .plot svg')
    .first()
    .evaluate((plot) => {
      const labels = Array.from(plot.querySelectorAll('text'))
      const y = labels.find((n) => n.textContent === '0.001221')?.getAttribute('y')
      return labels
        .filter((n) => n.getAttribute('y') === y)
        .map((n) => {
          const { left, right } = n.getBoundingClientRect()
          return { left, right }
        })
    })
  assert.ok(ticks.length >= 3 && ticks.every((t, i) => !i || t.left >= ticks[i - 1].right + 4))
  await p.setViewportSize({ width: 320, height: 740 })
  await go('switching')
  await fits('.readings.pairs')
  const matrix = p.locator('.sar-switches')
  const anchor = async () =>
    matrix
      .locator('tbody tr:first-child td:nth-child(-n+2)')
      .evaluateAll((cells) => cells.map((n) => n.getBoundingClientRect().x))
  const initial = await anchor()
  assert.ok(
    await matrix.evaluate((t) => {
      const viewport = t.parentElement
      viewport.scrollLeft = viewport.scrollWidth
      return viewport.scrollLeft > 0
    }),
  )
  assert.deepEqual(await anchor(), initial)
  await go('tones')
  await click('载入双音示例')
  await fits('.tone-list .readings')
  await go('ns')
  await click('逐拍回放')
  await fits('.trial-list')
  await click('参数对照')
  await click('开始扫描')
  await p.locator('.ns-scan tbody tr').nth(8).waitFor()
  await fits('.scan-list')
  console.log('Narrow FFT, dual-tone, switch matrix, NS-SAR timing and scan results OK')

  await p.close()
  console.log('On-screen vectors follow the theme, print preview and oscilloscope remain independent')

  const locked = await browser.newPage(options)
  observe(locked)
  await locked.addInitScript(() =>
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new DOMException('Denied', 'SecurityError')
      },
    }),
  )
  await locked.goto(index)
  await locked.locator('html[data-theme=light]').waitFor()
  await locked.locator('.switch-mode').click()
  await locked.locator('html[data-theme=dark] .scope-plot').waitFor()
  assert.deepEqual(errors, [])
  console.log('Storage-denied startup and in-memory appearance switching OK, zero external requests')
} finally {
  await browser.close()
}

import assert from 'node:assert/strict'
import { index, launch, ready, monitor } from './browser.mjs'

const browser = await launch()
const errors = []
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 1440, height: 900 },
    reducedMotion: 'reduce',
  })
  monitor(page, errors)
  page.setDefaultTimeout(10000)
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  await page.goto(index + '#fft')
  await ready(page)
  const routes = await page
    .locator('.side-nav a')
    .evaluateAll((links) => links.map((link) => link.hash.slice(1)))
  const go = async (id) => {
    await page.evaluate((id) => (location.hash = id), id)
    await page.locator('main[data-page="' + id + '"]').waitFor()
    await ready(page)
  }
  const field = (name) => page.getByLabel(name, { exact: true })
  const button = (name) => page.getByRole('button', { name, exact: true })
  const click = (name) => button(name).click()
  const dismiss = async () => {
    await page.keyboard.press('Escape')
    await page.locator('dialog[open]').waitFor({ state: 'hidden' })
  }
  const entry = page.locator('.page-name')
  const parent = page.locator('dialog[open]:not(:has(.manual))')
  const help = page.locator('dialog[open]:has(.manual)')
  const read = help.locator('.manual')
  const keys = () => page.evaluate(() => Object.keys(localStorage).sort())
  const intro = () => read.locator('.manual-intro').innerText()
  const pages = new Set()
  let visits = 0
  const inspect = async () => {
    const name = await help.getAttribute('aria-label')
    const problem = await help.evaluate((box) => {
      const panel = box.querySelector('.manual')
      const close = box.querySelector('.dialog-title .icon-btn')
      const area = box.getBoundingClientRect()
      if (getComputedStyle(document.body).overflow !== 'hidden') return 'background is scrollable'
      if (area.top < 0 || area.bottom > innerHeight + 1 || area.left < 0 || area.right > innerWidth + 1)
        return 'off screen'
      if (panel.clientHeight < 70 || panel.scrollTop !== 0) return 'unreadable start'
      for (const el of [
        box,
        ...box.querySelectorAll(
          '.dialog-inside, .dialog-title, .manual-tabs, button, .manual, li, p, section',
        ),
      ]) {
        if (el.scrollWidth > el.clientWidth + 1)
          return [el.className, el.innerText.slice(0, 75), el.scrollWidth - el.clientWidth]
      }
      const header = box.querySelector('.dialog-title').getBoundingClientRect()
      panel.scrollTop = panel.scrollHeight
      const end = panel.querySelector('section:last-child').getBoundingClientRect()
      if (end.bottom > area.bottom + 1 || end.bottom <= header.bottom) return 'cannot reach final tip'
      const c = close.getBoundingClientRect()
      if (
        c.top < area.top ||
        c.bottom > header.bottom + 1 ||
        !close.contains(document.elementFromPoint(c.x + c.width / 2, c.y + c.height / 2))
      )
        return 'close control obscured'
      return null
    })
    assert.equal(problem, null, name + ' ' + JSON.stringify(problem))
    assert.equal(await read.locator('ol li').count(), 3)
    assert.deepEqual(await read.locator('section h3').allTextContents(), ['操作示例', '注意事项'])
    for (const s of await read.locator('p').allTextContents()) {
      assert.ok(s.length > 8, name + ' ' + s)
      assert.doesNotMatch(s, /NaN|undefined|待补充/)
    }
    pages.add(await intro())
  }
  const visit = async (scope = entry, expected = '', first = '', all = false) => {
    const inner = scope === parent
    const title =
      expected || (await (inner ? parent.locator('.dialog-title h2') : entry.locator('h1')).innerText())
    const trigger = scope.getByRole('button', { name: '使用说明', exact: true })
    assert.equal(await trigger.count(), 1, title)
    assert.equal(await trigger.getAttribute('aria-haspopup'), 'dialog')
    assert.equal(await read.count(), 0)
    if (visits % 4 === 0) {
      await trigger.focus()
      await page.keyboard.press('Enter')
    } else await trigger.click()
    await help.waitFor()
    await ready(page)
    assert.equal(await help.getAttribute('aria-label'), title + ' · 使用说明')
    assert.equal(await page.locator('dialog[open]').count(), inner ? 2 : 1)
    assert.ok(await help.evaluate((d) => d.contains(document.activeElement)))
    const tabs = help.locator('.manual-tabs button')
    const current = help.locator('.manual-tabs button[aria-pressed=true]')
    if (first || (await tabs.count())) assert.equal(await current.innerText(), first || '基本操作')
    const summary = await intro()
    await inspect()
    if (all) {
      for (const t of await tabs.all()) {
        if ((await t.getAttribute('aria-pressed')) === 'true') continue
        const label = await t.innerText()
        await t.click()
        await ready(page)
        assert.equal(await current.innerText(), label)
        assert.notEqual(await intro(), summary)
        await inspect()
      }
    }
    if (visits % 3 === 0) await page.keyboard.press('Escape')
    else if (visits % 3 === 1) await help.getByRole('button', { name: '关闭', exact: true }).click()
    else await page.mouse.click(2, 2)
    await help.waitFor({ state: 'hidden' })
    assert.equal(await parent.count(), inner ? 1 : 0)
    assert.ok(await trigger.evaluate((node) => document.activeElement === node), title + ' lost focus')
    assert.equal(await page.evaluate(() => getComputedStyle(document.body).overflow === 'hidden'), inner)
    visits++
    return summary
  }

  for (const [width, height] of [
    [1440, 900],
    [320, 568],
  ]) {
    if (width === 320) await click('切换至深色外观')
    await page.setViewportSize({ width, height })
    const summaries = new Set()
    for (const route of routes) {
      await go(route)
      const collision = await page.locator('.title-row').evaluate((row) => {
        const areas = []
        for (const el of row.querySelectorAll('h1,.usage-button,.source-name,.actions')) {
          const r = el.getBoundingClientRect()
          if (r.left < 0 || r.right > innerWidth + 1 || !r.height) return 'outside ' + el.className
          if (
            areas.some(
              (b) =>
                Math.min(b.right, r.right) > Math.max(b.left, r.left) + 1 &&
                Math.min(b.bottom, r.bottom) > Math.max(b.top, r.top) + 1,
            )
          )
            return 'overlap ' + el.className
          areas.push(r)
        }
        return null
      })
      assert.equal(collision, null, route + ' ' + collision)
      summaries.add(await visit(entry, '', '', true))
      assert.equal(await page.locator('main').getAttribute('data-page'), route)
    }
    assert.equal(summaries.size, routes.length)
    console.log('Unique tool guides and subtopics at', width, 'px:', summaries.size)
  }
  assert.deepEqual(await keys(), ['adc-appearance'])
  await page.setViewportSize({ width: 1280, height: 720 })
  await go('fft')
  const rate = page.locator('.params input[aria-label="采样频率"]')
  const baseline = await page.locator('.metrics strong').allTextContents()
  await rate.fill('12.5')
  await visit()
  assert.equal(await rate.inputValue(), '12.5')
  assert.deepEqual(await page.locator('.metrics strong').allTextContents(), baseline)
  await click('撤销修改')
  await click('检查 4 段')
  await button('定位最低段').waitFor()
  await visit(entry, '', '分段检查')
  await click('智能诊断')
  await visit(entry, '', '智能诊断')
  await click('退出分段平均')
  await click('搜索工具')
  await field('输入工具名称或关键词').fill('IMD')
  await visit(parent)
  assert.equal(await field('输入工具名称或关键词').inputValue(), 'IMD')
  await dismiss()
  await click('工作台设置')
  await visit(parent)
  await dismiss()
  await click('工程与模板')
  await visit(parent)
  await click('管理会话数据')
  await visit(parent)
  await dismiss()
  await page.setViewportSize({ width: 320, height: 568 })
  await click('导入数据')
  await visit(parent, '', '基本操作', true)
  await page.locator('.format-example>button:first-child').nth(2).click()
  await page.locator('.capture-inspect:not(.updating) .capture-result').waitFor({ state: 'attached' })
  const delay = field('采样延时')
  await delay.fill('4')
  await delay.press('Tab')
  await page.locator('.capture-inspect:not(.updating) .capture-result').waitFor({ state: 'attached' })
  const preview = await page.locator('.capture-result').textContent()
  await visit(parent, '', '边沿取样')
  assert.equal(await delay.inputValue(), '4')
  assert.equal(await page.locator('.capture-result').textContent(), preview)
  const mapping = page.locator('.map-bits > button')
  await mapping.click()
  assert.equal(await mapping.getAttribute('aria-expanded'), 'true')
  await visit(parent, '', '总线码字')
  assert.equal(await mapping.getAttribute('aria-expanded'), 'true')
  assert.equal(await delay.inputValue(), '4')
  await click('返回文件选择')
  await page.locator('.format-example>button:first-child').nth(1).click()
  await page.locator('.capture-inspect:not(.updating) .capture-result').waitFor({ state: 'attached' })
  await visit(parent, '', '差分电压')
  assert.equal(await field('信号格式').inputValue(), 'diff')
  await click('返回文件选择')
  await page.locator('.format-example>button:first-child').first().click()
  await page.locator('.capture-inspect:not(.updating) .capture-result').waitFor({ state: 'attached' })
  await visit(parent, '', '总线码字')
  assert.equal(await field('信号格式').inputValue(), 'unsigned')
  await dismiss()
  await go('cdac')
  await click('设计参数')
  const weights = field('自定义位权')
  const draft = '512,256,128,64,32,16,8,4,2,1'
  await weights.fill(draft)
  await visit(parent)
  assert.equal(await weights.inputValue(), draft)
  await dismiss()
  await click('温度计与排布')
  await visit(entry, '', '温度计与排布')
  await button('返回共享设计').waitFor()
  await go('sar')
  await click('基础演示')
  await visit(entry, '', '基础演示')
  await go('library')
  await page.locator('.article-row .paper-title').first().click()
  await visit(parent, '专题文献')
  await dismiss()
  await page.getByRole('button', { name: /^ADC 性能表/ }).click()
  await visit(entry, '', 'ADC 性能表')
  await page.locator('.paper-list .paper-title').first().click()
  await visit(parent, '性能记录')
  await dismiss()
  await go('map')
  await click('我的 ADC')
  await field('设计名称').fill('手填设计')
  await visit(parent, '我的 ADC')
  assert.equal(await field('设计名称').inputValue(), '手填设计')
  await dismiss()
  await go('pvt')
  await page.locator('.pvt-figure svg').waitFor()
  await click('送入性能地图')
  await field('工况 1 功耗').fill('0.75')
  await visit(parent, '工况对标')
  assert.equal(await field('工况 1 功耗').inputValue(), '0.75')
  await dismiss()
  await page.setViewportSize({ width: 667, height: 320 })
  await go('ns')
  for (const tab of ['环路响应', '逐拍回放', '参数对照']) {
    await click(tab)
    await visit(entry, '', tab)
    assert.equal(await button(tab).getAttribute('aria-pressed'), 'true')
  }
  const [download] = await Promise.all([page.waitForEvent('download'), click('导出设计')])
  await field('选择闭环设计文件').setInputFiles(await download.path())
  await button('应用闭环设计').waitFor()
  await visit(parent)
  await dismiss()
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.keyboard.press('?')
  await page.locator('dialog[aria-label="使用指南"] .guide').waitFor()
  await dismiss()
  await click('使用说明')
  await go('hist')
  assert.equal(await help.count(), 0)
  assert.ok(await page.evaluate(() => getComputedStyle(document.body).overflow !== 'hidden'))
  assert.deepEqual(await keys(), ['adc-appearance'])
  assert.equal(pages.size, routes.length + 11 + 11)
  console.log(
    visits,
    'help dialogs,',
    pages.size,
    'distinct guides, focus, drafts, stacked dialogs and shortcuts OK',
  )
} finally {
  await browser.close()
}
assert.deepEqual(errors, [])

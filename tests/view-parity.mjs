// Compare the real, offline public release and current build under the
// same browser and user gestures. Browser contexts do not share settings.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, unlinkSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { baseline } from './reference.mjs'
import { launch, index, monitor, ready } from './browser.mjs'

const legacy = join(resolve('test-results'), 'adc-view-reference-' + process.pid + '.html')
const old = execFileSync('git', ['show', baseline + ':ADC Studio.html'], {
  windowsHide: true,
  maxBuffer: 2 << 20,
})
const errors = []
const browser = await launch()
async function exercise(url) {
  const p = await browser.newPage({
    viewport: { width: 1440, height: 920 },
    offline: true,
    reducedMotion: 'reduce',
    acceptDownloads: true,
  })
  p.setDefaultTimeout(16000)
  monitor(p, errors)
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  const button = (name) => p.getByRole('button', { name, exact: true })
  const field = (name) => p.getByLabel(name, { exact: true })
  const enter = async (name, value) => {
    await field(name).fill(String(value))
    await field(name).press('Enter')
  }
  const move = async (name, key = 'ArrowRight') => field(name).press(key)
  const pages = {}
  const snapshot = async (label) => {
    await ready(p)
    pages[label] = await p.locator('main .content').evaluate((root) => ({
      text: root.innerText.replace(/\s+/g, ' ').trim(),
      fields: Array.from(root.querySelectorAll('input,select,textarea'), (v) => [
        v.getAttribute('aria-label'),
        v.value,
        v.disabled,
      ]),
      buttons: Array.from(root.querySelectorAll('button'), (v) => [
        v.getAttribute('aria-label'),
        v.getAttribute('aria-pressed'),
        v.disabled,
      ]),
    }))
  }
  const download = async (name, key = name) => {
    assert(!Object.hasOwn(pages, key), key)
    const [file] = await Promise.all([p.waitForEvent('download'), button(name).click()])
    pages[key] = { name: file.suggestedFilename(), content: readFileSync(await file.path(), 'utf8') }
    await file.delete()
  }
  const go = async (page) => {
    await p.evaluate((id) => (location.hash = id), page)
    await p.locator('main[data-page="' + page + '"]').waitFor()
    await ready(p)
  }
  try {
    await p.goto(url + '#power')
    await p.locator('main[data-page="power"]').waitFor()
    await snapshot('power')
    assert.match(pages.power.text, /58\.4/)
    await enter('供电电压', 1.35)
    await enter('采样频率', 19.5)
    await move('SAR 位数')
    await enter('比较器', 0.24)
    await snapshot('power-edited')
    await download('功耗表')
    await button('恢复默认设置').click()
    await snapshot('power-reset')
    assert.deepEqual(pages['power-reset'], pages.power)
    await go('budget')
    await snapshot('budget')
    await enter('信号带宽', 142.857)
    await enter('温度', -15)
    await move('比较器', 'End')
    await move('目标 ENOB', 'ArrowLeft')
    await move('DAC 建立时间占比')
    await snapshot('budget-edited')
    await download('导出预算')
    await download('导出时序')
    await go('power')
    await go('budget')
    await snapshot('budget-reopened')
    assert.deepEqual(pages['budget-reopened'], pages['budget-edited'])
    await button('恢复默认设置').click()
    await snapshot('budget-reset')
    assert.deepEqual(pages['budget-reset'], pages.budget)
    for (const [width, height] of [
      [1440, 920],
      [375, 790],
    ]) {
      await p.setViewportSize({ width, height })
      await go('sampling')
      const chart = p.locator('main .plot svg').first()
      await chart.hover({ position: { x: 137, y: 81 } })
      await ready(p)
      pages['sampling-' + width] = {
        cursor: await p.locator('.plot-read').innerText(),
        traces: await chart.locator('path').evaluateAll((paths) => paths.map((n) => n.getAttribute('d'))),
        ticks: await chart.locator('text').allTextContents(),
      }
    }
    await p.setViewportSize({ width: 1440, height: 920 })
    await p.mouse.move(0, 0)
    await field('采样点数').selectOption('1024')
    await enter('目标输入频率', 6900)
    await snapshot('sampling-nyquist')
    await enter('目标输入频率', 612.412)
    await snapshot('sampling-custom')
    await download('下载参数')
    await go('sar')
    await snapshot('sar-shared-decision')
    await button('下一步').click()
    await enter('时间常数 τ', 0.12)
    await snapshot('sar-settling')
    await download('判决记录')
    await download('导出残差码流')
    await go('redundancy')
    await snapshot('tolerance-budget')
    await download('导出逐拍预算')
    await go('sar')
    await button('基础演示').click()
    await snapshot('ideal-sar')
    await button('下一步').click()
    await p.locator('.register button').nth(5).click()
    await button('单调下降').click()
    await enter('参考电压', 1.4)
    await snapshot('ideal-sar-step-six')
    await move('分辨率')
    await snapshot('ideal-sar-reset')
    await button('自动演示').click()
    await p.locator('.register button').nth(1).and(p.locator('.selected')).waitFor()
    await button('暂停').click()
    await snapshot('ideal-sar-paused')
    await go('cdac')
    await snapshot('shared-cdac')
    await field('差分拓扑').selectOption('3')
    await button('N 侧 D7').click()
    await enter('D7 系统偏差', 1.25)
    await button('DNL').click()
    await snapshot('shared-cdac-edited')
    await download('位权表')
    await download('Spectre 网表', 'shared-netlist')
    await button('设计参数').click()
    await button('恢复示例').click()
    await button('应用设计').click()
    await button('温度计与排布').click()
    await snapshot('binary-cdac')
    await button('生成排布').click()
    await p.locator('.layout-keys button').nth(2).click()
    await download('导出坐标')
    for (const type of ['binary', 'split', 'thermo']) {
      await field('阵列结构').selectOption(type)
      await enter('顶板寄生', 0.35)
      await field('指定支路').selectOption('B2')
      await move('B2 额外偏差')
      await button('DNL').click()
      await p.mouse.move(0, 0)
      await snapshot('capacitors-' + type)
      await download('Spectre 网表', 'spectre-' + type)
      await button('运行 64 次 Monte Carlo').click()
      await download('结果', 'sweep-' + type)
    }
    await go('fft')
    await button('高级设置').click()
    const settings = p.locator('section.params')
    await enter('采样频率', 12.345)
    await field('窗函数').selectOption('BH7')
    await button('取最后一段').click()
    pages['FFT draft'] = await settings.innerText()
    await button('撤销修改').click()
    pages['FFT reverted'] = await settings.innerText()
    await button('高级设置').click()
    const scope = p.locator('#spectrum-primary')
    const readSpectrum = async (label) => {
      await ready(p)
      pages[label] = await scope.evaluate((svg) => ({
        path: svg.querySelector('path[data-trace]').getAttribute('d'),
        axis: Array.from(svg.querySelectorAll('text'), (node) => node.textContent),
      }))
    }
    await scope.hover({ position: { x: 134, y: 103 } })
    await readSpectrum('FFT cursor')
    await scope.click({ position: { x: 255, y: 120 } })
    await readSpectrum('FFT lock')
    await button('放大频谱').click()
    await readSpectrum('FFT zoom')
    await button('对数').click()
    await scope.hover({ position: { x: 201, y: 64 } })
    await readSpectrum('FFT log')
    await button('功率谱密度').click()
    await readSpectrum('FFT density')
    await button('功率谱密度').click()
    await button('线性').click()
    await button('重置视图').click()
    pages.metrics = await p.locator('.metrics').innerText()
    const details = p.locator('section.details')
    for (const tab of ['谐波详情', '杂散排行', '噪声分析', '智能诊断']) {
      await button(tab).click()
      pages[tab] = await details.innerText()
      if (tab === '谐波详情' || tab === '杂散排行') {
        await download('导出 CSV', tab + ' CSV')
      }
    }
    await download('导出诊断')
    await button('谐波详情').click()
    await button('检查 4 段').click()
    await button('选择第 3 段').click()
    const frame = p.locator('.frames')
    pages['frame-draft'] = await frame.innerText()
    await button('定位最低段').click()
    pages['frame-worst'] = await frame.innerText()
    await download('导出分段 CSV')
    await go('linearity')
    await snapshot('static-initial')
    await enter('分辨率', 8)
    await field('激励类型').selectOption('sine')
    await button('INL').click()
    await enter('定位码字', 117)
    await p.locator('.code-graph').press('ArrowRight')
    await snapshot('linearity-cursor')
    await button('转换电平').click()
    await download('CSV')
    await download('SVG')
    await field('激励类型').selectOption('dc')
    await field('噪声单位').selectOption('mV')
    await button('占比').click()
    await snapshot('dc-stats')
    await go('hist')
    await snapshot('histogram')
    await go('tones')
    await button('载入双音示例').click()
    await button('多音结果').waitFor()
    await p.mouse.move(1, 1)
    await download('多音结果')
    await button('全部谱线').click()
    const products = p.locator('.tone-list')
    pages['intermodulation'] = await products.innerText()
    await button('手动指定').click()
    await button('按频点').click()
    await enter('载波 F2', 1124.25)
    await field('积分范围').selectOption('custom')
    await enter('下限频率', 130000)
    await enter('上限频率', 2400000)
    pages['adjusted-products'] = await products.innerText()
    await button('未分离').click()
    pages['unresolved-products'] = await products.innerText()
    await enter('载波 F2', 1001)
    pages['collision'] = await p.locator('main [role=alert]').innerText()
    await go('decimate')
    await field('抽取倍率').selectOption('4')
    await button('滤波系数').waitFor()
    await button('滤波响应').click()
    await p.mouse.move(0, 0)
    await snapshot('fir-4x')
    await download('滤波系数')
    await download('抽取码流')
    await button('周期延拓').click()
    await button('滤波系数').waitFor()
    await snapshot('fir-cyclic')
    await field('每级抽头数').selectOption('31')
    await field('通带比例').selectOption('0.6')
    await button('滤波系数').waitFor()
    await snapshot('fir-retuned')
    await go('fft')
    await button('导入数据').click()
    const dialog = p.locator('dialog[open]')
    await dialog.locator('input[type=file]').setInputFiles('examples/ViVA_DOUT_EOC.vcsv')
    const preview = dialog.locator('.capture-inspect:not(.updating) .capture-result')
    await preview.waitFor()
    await preview.locator('svg[role=img]').hover({ position: { x: 122, y: 49 } })
    await ready(p)
    pages['capture-eoc'] = await preview.innerText()
    pages['capture-traces'] = await preview
      .locator('path')
      .evaluateAll((all) => all.map((v) => v.getAttribute('d')))
    await preview.getByRole('button', { name: '末尾', exact: true }).click()
    await preview.getByRole('button', { name: /个取样值/ }).click()
    await ready(p)
    pages['capture-end'] = await preview.innerText()
    await p.keyboard.press('Escape')
    await go('delay')
    await button('导出扫描 CSV').waitFor()
    await p.mouse.move(0, 0)
    await ready(p)
    pages.delay = await p.locator('main .verdict').innerText()
    pages.phaseCurve = await p
      .locator('.delay-chart path')
      .evaluateAll((paths) => paths.map((path) => path.getAttribute('d')))
    await download('导出扫描 CSV')
    await enter('延时步长', 5)
    await button('开始扫描').click()
    await button('导出扫描 CSV').waitFor()
    pages.phaseResults = await p.locator('.delay-list').innerText()
    await go('pvt')
    await p.locator('.pvt-figure svg').waitFor()
    const saveBatch = async (key) => {
      await ready(p)
      const summary = await p.locator('.lab-summary').innerText()
      const rows = await p.locator('.batch-table table').innerText()
      const bins = await p.locator('.pvt-hist > div').evaluateAll((list) => list.map((el) => el.title))
      pages[key] = { summary, rows, bins }
    }
    await saveBatch('pvt')
    await field('统计指标').selectOption('enob')
    await field('结果排序').selectOption('low')
    await enter('ENOB 下限', 11.2)
    await field('结果筛选').selectOption('out')
    await saveBatch('pvt-sorted')
    await download('CSV', 'pvt-table')
    await go('calibration')
    await snapshot('calibrated')
    await download('指标 CSV')
    await download('导出系数')
    await download('重构码流 CSV')
    await download('导出位权 CSV')
    await button('位权修正').click()
    await field('校准方法').selectOption('lms')
    await enter('训练轮数', 3)
    await snapshot('lms')
    await field('校准方法').selectOption('gain')
    await snapshot('gain')
    await button('转入手动微调').click()
    await enter('D1 重构权重', 129)
    await snapshot('manual-coefficients')
    await field('校准方法').selectOption('ls')
    await go('switching')
    await snapshot('switch-top')
    await button('净供能').click()
    await field('开关策略').selectOption('custom')
    await field('D1 动作').selectOption('split')
    await snapshot('switch-custom')
    await download('逐拍 CSV')
    await download('下载对齐示例')
    await field('导入顶板波形').setInputFiles({
      name: 'align.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(pages['下载对齐示例'].content),
    })
    await download('导出对齐结果')
    await button('扫描全码域').click()
    await button('扫描全码域').waitFor()
    await download('导出能量扫描')
    await go('ntf')
    await snapshot('ntf-default')
    await download('导出系数', 'ntf-biquad')
    await button('三阶').click()
    await button('Z2').click()
    await enter('实部', 0.9538)
    await enter('虚部', -0.2036)
    await button('Z1').click()
    assert.equal(await field('虚部').inputValue(), '0.204')
    await field('过采样率 OSR').selectOption('32')
    await move('峰值上限')
    await move('闭环测试幅度')
    await button('搜索候选极点').click()
    await snapshot('ntf-searched')
    await download('导出系数', 'ntf-after-search')
    const response = p.locator('.root-response .plot svg')
    for (const mode of ['相频', '幅频']) {
      await button(mode).click()
      await ready(p)
      pages['log-' + mode] = await response
        .locator('path')
        .evaluateAll((ps) => ps.map((n) => n.getAttribute('d')))
    }
    await p.getByRole('switch', { name: '对数频率轴' }).click()
    await snapshot('ntf-linear')
    await button('P3').click()
    await enter('实部', 1)
    await snapshot('ntf-unstable')
    assert(await button('送入架构仿真').isDisabled())
    await button('一阶').click()
    await button('搜索候选极点').click()
    await download('导出系数', 'ntf-single')
    await button('恢复默认设置').click()
    await go('ns')
    const nsReady = async () => {
      await p.locator('.ns-lab .scope-plot').waitFor()
      await p.mouse.move(0, 0)
      await ready(p)
    }
    await nsReady()
    await snapshot('loop-default')
    await button('参数对照').click()
    for (const [mode, total] of [
      ['architecture', 9],
      ['ablation', 7],
      ['repeat', 32],
      ['osr', 7],
    ]) {
      await field('扫描项目').selectOption(mode)
      await button('开始扫描').click()
      await p
        .locator('.ns-scan tbody tr')
        .nth(total - 1)
        .waitFor()
      await button('开始扫描').waitFor()
      await snapshot('scan-' + mode)
      await download('扫描 CSV', 'scan-file-' + mode)
    }
    await button('频谱对照').click()
    await field('架构').selectOption('Hybrid')
    await p.getByText('激励与频谱设置', { exact: true }).click()
    await p.getByRole('switch', { name: '自动选择相干频点' }).click()
    await enter('输入频点', 237)
    await field('过采样率 OSR').selectOption('32')
    await field('分析点数').selectOption('4096')
    assert.equal(await field('输入频点').inputValue(), '59')
    await field('频谱窗').selectOption('BH7')
    await enter('CIFF 增益', 0.45)
    await p.getByRole('switch', { name: '叠加 kT/C 噪声' }).click()
    await enter('温度', 55)
    await nsReady()
    await snapshot('loop-hybrid')
    await button('共享 SAR').click()
    await field('数字重构').selectOption('calibrated')
    await p.getByText('屏蔽阵列误差', { exact: true }).click()
    await p.getByRole('switch', { name: '关闭建立误差' }).click()
    await p.getByRole('switch', { name: '关闭随机失配' }).click()
    await p.locator('.ns-lab .tool-main [role=alert]').filter({ hasText: '手动微调' }).waitFor()
    await snapshot('loop-needs-calibration')
    await field('数字重构').selectOption('physical')
    await nsReady()
    await snapshot('loop-shared')
    await button('恢复默认设置').click()
    await nsReady()
    await go('sweep')
    await button('导出 99 点').waitFor({ timeout: 45000 })
    await button('定位最佳点').click()
    await snapshot('grid-optimum')
    pages['grid-details'] = await p
      .locator('.heat-table button')
      .evaluateAll((buttons) => buttons.map((b) => [b.title, b.style.backgroundColor, b.style.color]))
    await download('导出 99 点', 'loop-heatmap')
    await p.locator('.heat-table button').nth(14).click()
    await snapshot('grid-select')
    await button('应用到闭环').click()
    await nsReady()
    await snapshot('loop-from-grid')
    await go('yield')
    await enter('抽样次数', 12)
    await enter('起始种子', 7001)
    await button('开始抽样').click()
    await p.locator('.lab-note', { hasText: '抽样完成' }).waitFor()
    await p.mouse.move(0, 0)
    await snapshot('yield-12')
    await download('导出 CSV', 'yield-results')
    await button('下一页').click()
    await snapshot('yield-page-two')
    await button('载入阵列').first().click()
    await p.locator('main[data-page="cdac"]').waitFor()
    pages['yield-seed'] = await field('失配种子').inputValue()
    return pages
  } finally {
    await p.context().close()
  }
}
let created = false
try {
  writeFileSync(legacy, old, { flag: 'wx' })
  created = true
  const expected = await exercise(pathToFileURL(legacy).href)
  const actual = await exercise(index)
  assert.deepEqual(errors, [])
  assert.deepEqual(Object.keys(actual), Object.keys(expected))
  for (const key of Object.keys(expected)) assert.deepEqual(actual[key], expected[key], key)
  console.log('Offline v0.8.0 UI states and downloads identical:', Object.keys(actual).length)
} finally {
  if (created) unlinkSync(legacy)
  await browser.close()
}

import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { decode, encode } from '../scripts/codec.mjs'
import { index, launch, ready, monitor } from './browser.mjs'

const browser = await launch()
const p = await browser.newPage({
  offline: true,
  viewport: { width: 1440, height: 960 },
  acceptDownloads: true,
  reducedMotion: 'reduce',
})
p.setDefaultTimeout(10000)
const errors = []
monitor(p, errors)
p.on('request', (r) => {
  if (/^https?:/.test(r.url())) errors.push(r.url())
})
const btn = (name) => p.getByRole('button', { name, exact: true })
const click = (name) => btn(name).click()
const field = (name) => p.getByLabel(name, { exact: true })
const fill = async (label, value) => {
  await field(label).fill(String(value))
  await field(label).blur()
}
const go = async (id) => {
  await p.evaluate((id) => (location.hash = id), id)
  await p.locator('.side-nav .current[href="#' + id + '"]').waitFor({ state: 'attached' })
  await ready(p)
}
const load = async (file) => {
  await click('导入数据')
  await p.locator('dialog input[type=file]').setInputFiles(file)
  await p.locator('dialog .capture-inspect:not(.updating) .capture-result').waitFor()
}
const closed = async () => {
  await p.locator('dialog').waitFor({ state: 'hidden' })
  await ready(p)
}
const accept = async () => {
  await click('导入并分析')
  await closed()
}
const table = (name, rows, signal = '/VOUT') => ({
  name,
  mimeType: 'text/csv',
  buffer: Buffer.from('time_s,' + signal + '\n' + rows.join('\n')),
})
const item = (title) => p.locator('.export-item').filter({ hasText: title })
const download = async (trigger, save) => {
  const [file] = await Promise.all([
    p.waitForEvent('download'),
    typeof trigger === 'string' ? click(trigger) : trigger.click(),
  ])
  assert.equal(await file.failure(), null)
  if (save) await file.saveAs('test-results/v61-' + save)
  return fs.readFile(await file.path())
}
const check = async (name) => {
  await ready(p)
  if (process.env.SNAP)
    await p.screenshot({ path: 'test-results/v61-' + name + '.png', style: '.toast{visibility:hidden}' })
  const over = await p.evaluate(() =>
    ['html', 'dialog', '.capture-result', '.frames', '.record', '.records'].flatMap((css) =>
      Array.from(document.querySelectorAll(css))
        .filter((x) => x.scrollWidth > x.clientWidth + 1)
        .map((x) => [css, x.scrollWidth, x.clientWidth]),
    ),
  )
  assert.deepEqual(over, [], name)
  assert.doesNotMatch(await p.locator('body').innerText(), /NaN|Infinity|undefined/)
}
const manage = async () => {
  await p.locator('.source-name').click()
  await p.locator('.datasets .pop-menu button').filter({ hasText: '管理会话数据' }).click()
  await p.locator('.records').waitFor()
}
const restore = async (buffer) => {
  await click('工程与模板')
  await field('选择工程文件').setInputFiles({
    name: 'test.adcproj',
    mimeType: 'application/octet-stream',
    buffer,
  })
  await click('恢复工程')
  await closed()
}
const row = (i) => p.locator('.record').nth(i)
const source = p.locator('.source-name')
const sndr = async () => parseFloat(await p.locator('[data-metric="sndr"]').innerText())
const data = 'examples/Spectre_12bit.csv'
try {
  await p.goto(index + '#fft')
  await ready(p)
  assert.equal(
    await p.evaluate(async () => {
      const [face] = await document.fonts.load('650 14px Inter', '73.83 dB')
      return face?.status
    }),
    'loaded',
  )
  await load('examples/ViVA_DOUT_EOC.vcsv')
  await click('末尾')
  await p.locator('.capture-plot footer').filter({ hasText: '#1,023' }).waitFor()
  await click('查看这 13 个取样值')
  const last = p.locator('.capture-result tbody tr').last()
  assert.match(await last.innerText(), /^1023\s+102\.32 µs\s+1099/)
  await fill('预览起点', 489)
  await p.locator('.capture-plot footer').filter({ hasText: '#489' }).waitFor()
  assert.match(await p.locator('.capture-result tbody tr').first().innerText(), /^489\s+48\.92 µs\s+582/)
  await accept()
  assert.equal(await sndr(), 73.83)
  await load(
    table(
      'clipped.csv',
      Array.from({ length: 2048 }, (_, i) => i / 1e6 + ',' + (i === 977 ? 1.5 : 0.7 * Math.sin(i * 0.3))),
    ),
  )
  await click('首次超量程 #977')
  await p.locator('.capture-plot footer').filter({ hasText: '#977' }).waitFor()
  assert.match(await p.locator('.capture-plot footer').innerText(), /1\.5 V/)
  assert.equal(await field('预览起点').inputValue(), '971')
  await p.setViewportSize({ width: 360, height: 740 })
  await click('查看预览')
  await check('preview-narrow')
  await click('取消')
  await p.setViewportSize({ width: 1440, height: 960 })
  console.log('VCSV markers, absolute preview coordinates, clipping and unchanged FFT input OK')

  const n = 1001,
    start = 11
  const rows = Array.from({ length: n * 4 + start + 5 }, (_, i) => {
    const t = (2 * Math.PI * (i - start)) / n
    const a = [0.00008, 0.0008, 0.008, 0.00025][Math.floor((i - start) / n)] || 0
    return 0.00032 + i / (n * 1000) + ',' + (0.8 * Math.sin(53 * t) + a * Math.cos(106 * t) + 0.03125)
  })
  await load(table('segments.csv', rows))
  await accept()
  await field('FFT 点数').selectOption('-1')
  await fill('自定义 FFT 点数', n)
  await click('高级设置')
  await fill('起始样本', start)
  await field('功率平均段数').selectOption('4')
  await click('应用并分析')
  await p.locator('.frames').waitFor()
  const avg = await sndr()
  assert.ok(avg > 45 && avg < 47)
  assert.match(await p.locator('.frames').innerText(), /第 3 段 · 样本 2,013/)
  await click('选择第 2 段')
  assert.match(await p.locator('.frame-read').innerText(), /第 2 段/)
  await click('定位最低段')
  await field('功率平均段数').selectOption('3')
  assert.ok(await btn('查看该段频谱').isDisabled())
  await field('功率平均段数').selectOption('4')
  const frames = (await download('导出分段 CSV', 'frames.csv')).toString()
  assert.equal(frames.split('\n').length, 5)
  assert.doesNotMatch(frames, /NaN|Infinity/)
  await click('查看该段频谱')
  assert.equal(await sndr(), 40)
  assert.equal(await field('起始样本').inputValue(), '2013')
  await go('export')
  await go('fft')
  await click('上一段')
  assert.equal(await sndr(), 60)
  await click('下一段')
  assert.equal(await sndr(), 40)
  await click('返回分段平均')
  assert.equal(await sndr(), avg)
  await p.setViewportSize({ width: 360, height: 740 })
  await p.locator('.frames').scrollIntoViewIfNeeded()
  await check('frames-narrow')
  const details = p.locator('.frame-details span')
  assert.match(await details.first().innerText(), /^时间 .* ms – .* ms$/)
  assert.match(await details.last().innerText(), /^基波 53 kHz · -1.94 dBFS$/)
  assert.ok((await details.last().boundingBox()).y > (await details.first().boundingBox()).y)
  await p.setViewportSize({ width: 1440, height: 960 })
  await go('decimate')
  assert.equal(await field('抽取输入段').inputValue(), '2')
  await field('抽取输入段').selectOption('1')
  await p.locator('.tool-main .stats').filter({ hasText: '60.00 dB' }).waitFor()
  await field('抽取输入段').selectOption('2')
  await p.locator('.tool-main .stats').filter({ hasText: '40.00 dB' }).waitFor()
  await download('抽取码流', 'filtered.csv')
  await go('export')
  assert.deepEqual((await download(item('分段检查'))).toString(), frames)
  const report = (await download(item('分析报告'))).toString()
  assert.match(report, /分段检查/)
  assert.match(report, /最低 SNDR/)
  assert.doesNotMatch(report, /NaN|undefined|Infinity/)
  const reportPage = await browser.newPage({ offline: true })
  monitor(reportPage, errors)
  await reportPage.setContent(report)
  const cells = () => reportPage.locator('tbody td').allTextContents()
  const originalValues = await cells()
  assert.equal(await reportPage.locator('table.segments td').count(), 32)
  for (const width of [320, 390, 768, 1160]) {
    await reportPage.setViewportSize({ width, height: 800 })
    await ready(reportPage)
    const issues = await reportPage.evaluate(() => {
      const errors = []
      for (const node of document.querySelectorAll('html,body,table,tbody,tbody tr,td,article')) {
        if (node.scrollWidth > node.clientWidth + 2) errors.push(node.tagName + ' overflow')
      }
      for (const row of document.querySelectorAll('table:not(.src) tbody tr')) {
        const labels = Array.from(row.closest('table').querySelectorAll('th'), (th) => th.textContent)
        const boxes = []
        for (const [i, td] of Array.from(row.cells).entries()) {
          if (td.dataset.field !== labels[i]) errors.push('missing label ' + labels[i])
          const box = td.getBoundingClientRect()
          if (
            boxes.some(
              (r) =>
                Math.min(r.right, box.right) > Math.max(r.left, box.left) + 1 &&
                Math.min(r.bottom, box.bottom) > Math.max(r.top, box.top) + 1,
            )
          )
            errors.push('overlap ' + td.dataset.field)
          boxes.push(box)
        }
      }
      return errors.slice(0, 3)
    })
    assert.deepEqual(issues, [], width + ' px report')
    assert.deepEqual(await cells(), originalValues)
  }
  await reportPage.emulateMedia({ media: 'print' })
  assert.ok(await reportPage.locator('table.segments thead').isVisible())
  assert.equal(
    await reportPage
      .locator('table.segments tbody tr')
      .first()
      .evaluate((n) => getComputedStyle(n).display),
    'table-row',
  )
  assert.deepEqual(await cells(), originalValues)
  await reportPage.close()
  console.log('Report values, column labels and geometry at four widths and print layout OK')
  const settings = JSON.parse(await download(item('分析设置'), 'settings.json'))
  assert.equal(settings.stability.worst, 2)
  assert.equal(settings.segments.length, 4)
  await download(item('当前采样段'), 'samples.csv')
  await download(item('频谱数据'), 'spectrum.csv')
  console.log('Frame review, worst record drill-down, return, selected FIR, report and CSV/JSON OK')
  await go('fft')
  await fill('采样频率', 2)
  await btn('撤销修改').waitFor()
  await go('export')
  assert.match(await p.locator('.pending-tool').innerText(), /未应用/)
  const old = JSON.parse(await download(item('分析设置')))
  assert.ok(Math.abs(old.params.fs - 1001000) < 1e-6)
  await go('fft')
  assert.equal(await field('采样频率').inputValue(), '2')
  await click('工程与模板')
  await p.locator('dialog .hint').filter({ hasText: '尚未应用' }).waitFor()
  await click('关闭')
  await click('撤销修改')
  assert.equal(await field('采样频率').inputValue(), '1.001')
  await fill('采样频率', 2)
  await click('应用并分析')
  await click('工程与模板')
  const saved = await download('保存工程')
  const damaged = Buffer.from(saved)
  const offset = 12 + saved.readUInt32LE(8)
  const manifest = JSON.parse(saved.subarray(12, offset).toString())
  const samples = manifest.sources[manifest.active].samples
  assert.equal(samples.adcBlock, 'f64')
  damaged[offset + samples.offset + 16] ^= 1
  await field('选择工程文件').setInputFiles({
    name: 'bad.adcproj',
    mimeType: 'application/octet-stream',
    buffer: damaged,
  })
  await p.locator('dialog [role=alert]').filter({ hasText: '校验失败' }).waitFor()
  await click('关闭')
  assert.match(await source.innerText(), /segments\.csv/)
  assert.equal(await field('采样频率').inputValue(), '2')
  await p.reload()
  await restore(saved)
  assert.equal(await field('采样频率').inputValue(), '2')
  await click('智能诊断')
  assert.match(await p.locator('.monitor-main').innerText(), /频率轴已手动修改/)
  await p.locator('.params').getByRole('button', { name: '恢复默认设置' }).click()
  assert.equal(await field('采样频率').inputValue(), '1.001')
  await click('应用并分析')
  assert.equal(await field('FFT 点数').inputValue(), '2048')
  console.log('Original acquisition settings preserved separately from the applied FFT configuration OK')
  await p.reload()
  for (let i = 0; i < 8; i++) {
    await load(data)
    await accept()
  }
  const before = await source.innerText()
  await load('examples/ViVA_Differential.csv')
  await click('导入并分析')
  await p.locator('.records').waitFor()
  assert.equal(await p.locator('.record').count(), 8)
  await click('取消添加')
  await closed()
  assert.equal(await source.innerText(), before)
  await click('工程与模板')
  await field('选择替换波形').setInputFiles(data)
  await p.locator('.records').waitFor()
  const backup = await download('备份当前工程')
  const header = JSON.parse(backup.subarray(12, 12 + backup.readUInt32LE(8)).toString())
  assert.equal(header.sources.length, 8)
  await row(2).getByText('替换这组').click()
  await click('取消')
  await click('取消添加')
  await closed()
  await load('examples/ViVA_Differential.csv')
  await click('导入并分析')
  await row(2).getByText('替换这组').click()
  await p.setViewportSize({ width: 360, height: 740 })
  await check('replace-small')
  await click('确认替换')
  await closed()
  assert.match(await source.innerText(), /Differential/)
  await manage()
  assert.equal(await p.locator('.record').count(), 8)
  assert.doesNotMatch(await p.locator('.record-list').innerText(), /Spectre_12bit\.csv · 6/)
  await row(0).getByText('改名').click()
  await fill('数据别名', 'Spectre_12bit.csv')
  assert.ok(await btn('保存别名').isDisabled())
  await fill('数据别名', '温度验证 <200>')
  await click('保存别名')
  await check('records-small')
  const alias = await download('备份当前工程')
  await row(0).getByText('移除').click()
  await click('确认移除')
  assert.equal(await p.locator('.record').count(), 7)
  await click('完成')
  assert.equal(await source.innerText(), before)
  await p.setViewportSize({ width: 1440, height: 960 })
  await restore(alias)
  assert.match(await source.innerText(), /温度验证/)
  await go('export')
  const raw = (await download(item('分析报告'))).toString()
  assert.match(raw, /温度验证 &lt;200&gt;/)
  assert.doesNotMatch(raw, /温度验证 <200>/)
  await restore(backup)
  await go('fft')
  await manage()
  assert.equal(await p.locator('.record').count(), 8)
  assert.match(await p.locator('.record-list').innerText(), /Spectre_12bit\.csv · 6/)
  await click('完成')
  const renamePeer = async (alias) => {
    await row(1).getByText('改名').click()
    await fill('数据别名', alias)
    await click('保存别名')
    await click('完成')
  }
  const removePeer = async () => {
    await row(1).getByText('移除').click()
    await click('确认移除')
    await click('完成')
  }
  await go('hist')
  await p.locator('.code-option').filter({ hasText: 'Spectre_12bit.csv · 7' }).locator('input').check()
  const legend = p.locator('.pvt-legend')
  assert.equal(await legend.count(), 2)
  await manage()
  await renamePeer('静态对照')
  assert.match(await legend.last().innerText(), /静态对照/)
  await manage()
  await removePeer()
  assert.equal(await legend.count(), 0)
  await go('paper')
  const paperManage = async () => {
    await click('工程与模板')
    await click('管理会话数据')
  }
  await click('Spectre_12bit.csv · 6')
  assert.equal(await field('曲线颜色 2').count(), 1)
  await paperManage()
  await renamePeer('图稿对照')
  assert.equal(await btn('图稿对照').getAttribute('aria-pressed'), 'true')
  assert.equal(await field('曲线颜色 2').count(), 1)
  await paperManage()
  await removePeer()
  assert.equal(await field('曲线颜色 2').count(), 0)
  console.log('Histogram and figure comparisons follow renamed and removed records OK')
  await go('fft')
  await manage()
  await click('全部移除')
  await click('确认清空')
  assert.equal(await p.locator('.record').count(), 0)
  await click('完成')
  assert.match(await source.innerText(), /SAR_ADC_10MSps/)
  console.log(
    'Session capacity, swap and import cancellation, backups, aliases, mobile replacement and removal OK',
  )

  await field('FFT 点数').selectOption('64')
  await click('高级设置')
  await field('功率平均段数').selectOption('128')
  await click('应用并分析')
  assert.equal(await p.locator('.frame-strip button').count(), 128)
  await click('选择第 128 段')
  await click('查看该段频谱')
  assert.equal(await field('起始样本').inputValue(), String(127 * 64))
  assert.ok(await btn('下一段').isDisabled())
  await click('返回分段平均')
  assert.equal(await btn('选择第 128 段').getAttribute('aria-pressed'), 'true')
  await click('退出分段平均')
  assert.equal(await field('功率平均段数').inputValue(), '1')
  await load(
    table(
      'flat.csv',
      Array.from({ length: 1024 }, (_, i) => i / 1e6 + ',0.25'),
    ),
  )
  await accept()
  assert.match(await p.locator('.reading').innerText(), /基波频率\s+—/)
  assert.match(await p.locator('.monitor-main').innerText(), /数据没有交流分量/)
  await go('export')
  assert.ok(await item('Verilog-A').isDisabled())
  assert.equal(JSON.parse(await download(item('分析设置'))).signalHz, null)
  assert.match((await download(item('谐波详情'))).toString(), /"1","","","","","No signal"/)
  await go('fft')
  await load(
    table(
      'edge.csv',
      Array.from(
        { length: 1024 },
        (_, i) => i / 1e6 + ',' + (0.7 * Math.sin((i * Math.PI) / 4) + 0.0007 * Math.cos((i * Math.PI) / 2)),
      ),
    ),
  )
  await accept()
  await field('过采样率 OSR').selectOption('2')
  await click('应用并分析')
  assert.ok(Number.isFinite(await sndr()))
  assert.match(await p.locator('[data-metric="thd"]').innerText(), /—/)
  await go('export')
  assert.match((await download(item('谐波详情'))).toString(), /"2","[^"]+","256","","","Band edge"/)
  assert.match((await download(item('分析报告'))).toString(), /跨带宽边界/)
  console.log('128-frame review, full-scale edge cases, missing frequency and band-edge exports OK')
  await go('ns')
  await p.locator('.ns-lab .scope-plot').waitFor()
  const asRows = (buffer) =>
    buffer
      .toString()
      .trim()
      .split(/\r?\n/)
      .slice(1)
      .map((r) => r.split(',').map(Number))
  const stream = asRows(await download('完整码流'))
  await click('送入频谱分析')
  await source.filter({ hasText: 'NS_EF2' }).waitFor()
  await go('export')
  const codes = asRows(await download(item('当前采样段')))
  assert.equal(codes.length, 16384)
  for (const [i, record] of stream.entries()) {
    assert.equal(codes[i][2], parseInt(record.slice(-8).join(''), 2))
    assert.equal(codes[i][1], record[2])
  }
  assert.equal(stream.length, codes.length)
  console.log('All 16,384 exported codes match independent reconstruction from eight bit decisions OK')

  await go('ns')
  await p.locator('.ns-lab .scope-plot').waitFor()
  await field('分析点数').selectOption('4096')
  await click('参数对照')
  await field('扫描项目').selectOption('osr')
  await click('开始扫描')
  const scan = p.locator('.ns-scan tbody tr')
  await scan.nth(6).waitFor()
  assert.match(await scan.last().innerText(), /128×[\s\S]*27\.34375 kHz · Bin 7/)
  const sweep = (await download('扫描 CSV')).toString().trim().split(/\r?\n/)
  assert.equal(sweep.length, 8)
  assert.match(sweep[0], /"input_bin"$/)
  for (const line of sweep.slice(1)) {
    const cells = line.slice(1, -1).split('","')
    const bin = Number(cells.at(-1))
    assert.equal(bin % 2, 1)
    assert.equal(Number(cells[1]), (16e6 * bin) / 4096)
  }
  await field('扫描项目').selectOption('level')
  assert.equal(await scan.count(), 0)
  console.log('OSR set, measured frequencies and exported input bins agree for all seven cases')

  // Damage the zlib checksum without changing decoded bytes or payload length.
  // The loader must fail closed, before executing any application code.
  const html = await fs.readFile(new URL(index), 'utf8')
  const corruptedBundle = html.replace(/(data-size="(\d+)">)([^<]+)(?=<\/script>)/, (_, start, n, data) => {
    const packed = decode(data, Number(n))
    packed[packed.length - 1] ^= 1
    return start + encode(packed)
  })
  assert.ok(corruptedBundle !== html)
  await p.goto('about:blank')
  await p.setContent(corruptedBundle)
  assert.match(await p.locator('#root').innerText(), /离线文件未能加载/)
  assert.equal(await p.locator('.side-nav').count(), 0)
  console.log('Bundled Inter loads offline and a damaged bundle stops before startup OK')
  assert.deepEqual(errors, [])
} catch (e) {
  console.log(p.url(), (await p.locator('body').innerText()).slice(-560))
  await p.screenshot({ path: 'test-results/v61-failure.png' })
  throw e
} finally {
  await browser.close()
}

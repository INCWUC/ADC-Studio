import { chromium } from 'playwright-core'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import fs from 'node:fs'
const executablePath = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/chromium',
  '/usr/bin/google-chrome',
].find((p) => p && fs.existsSync(p))
export const index = pathToFileURL(path.resolve('ADC Studio.html')).href
export const launch = () =>
  chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-background-networking', '--disable-component-update'],
  })
export function monitor(page, errs = []) {
  page.on('pageerror', (e) => {
    console.log('PageError', e.message)
    errs.push(e.message)
  })
  page.on('console', (e) => {
    if (e.type() === 'error') {
      console.log(e.text())
      errs.push(e.text())
    }
  })
}
export const ready = async (page) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
  })
}
fs.mkdirSync('test-results', { recursive: true })

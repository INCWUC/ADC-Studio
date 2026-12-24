import { build } from 'esbuild'
import { readFileSync, writeFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf-8')
const licenses =
  'ADC Studio\n' +
  read('LICENSE') +
  '\n' +
  ['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/inter', 'fflate']
    .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE'))
    .join('\n\n') +
  '\n\nB. Murmann, ADC Performance Survey 1997–2026\nhttps://github.com/bmurmann/ADC-survey\n' +
  read('data/SURVEY-LICENSE')
const worker = await build({
  entryPoints: ['src/reader.worker.ts'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  charset: 'utf8',
  format: 'iife',
  legalComments: 'inline',
})
const result = await build({
  entryPoints: ['src/main.tsx'],
  bundle: true,
  write: false,
  minify: true,
  target: 'es2022',
  define: {
    'process.env.NODE_ENV': '"production"',
    STUDIO_LICENSES: JSON.stringify(licenses),
    CAPTURE_SCRIPT: JSON.stringify(worker.outputFiles[0].text),
  },
  legalComments: 'inline',
  charset: 'utf8',
})
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')
const font = readFileSync(
  'node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
).toString('base64')
const css = ['base', 'spectrum', 'tools', 'capture', 'lab'].map((x) => read('src/' + x + '.css')).join('\n')
const icon = encodeURIComponent(read('src/logo.svg'))
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#185dff"><title>ADC Studio · 频谱分析</title>
<link rel="icon" href="data:image/svg+xml,${icon}">
<style>@font-face{font-family:Inter;font-weight:100 900;font-style:normal;font-display:swap;src:url(data:font/woff2;base64,${font}) format("woff2")}${css}</style></head>
<body><div id="root"></div><noscript>请启用 JavaScript 使用 ADC Studio。</noscript>
<script>${js}</script></body></html>`
writeFileSync('ADC Studio.html', html)
console.log('Built ADC Studio.html', Math.round(Buffer.byteLength(html) / 1024), 'KiB')

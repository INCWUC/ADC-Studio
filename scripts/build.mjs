import './moon.mjs'
import { build, transform } from 'esbuild'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { columns, unpack } from './library.mjs'
import { encode, decode, adler32 } from './codec.mjs'
import lzma from 'lzma'
import { inflateBundle } from '../_build/adc-boot.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf-8')
// Avoid publishing an offline page whose embedded version differs from the
// independently packaged library or the workspace import.
const { version } = JSON.parse(read('package.json'))
const lock = JSON.parse(read('package-lock.json'))
assert.equal(lock.version, version)
assert.equal(lock.packages[''].version, version)
for (const module of ['moonbit', 'browser']) {
  const manifest = read(module + '/moon.mod')
  assert.equal(manifest.match(/^version\s*=\s*"([^"]+)"/m)?.[1], version, module + ' module version')
}
assert(read('browser/moon.mod').includes('"incwuc/adc_studio@' + version + '"'), 'browser library version')

const licenses =
  'ADC Studio\n' +
  read('LICENSE') +
  '\n\nMoonBit core · https://github.com/moonbitlang/core\n' +
  read('third_party/moonbit-core/NOTICE') +
  '\n' +
  read('third_party/moonbit-core/LICENSE') +
  '\n\nLZMA-JS 2.3.2 · https://github.com/nmrugg/LZMA-JS\n' +
  read('third_party/lzma/LICENSE') +
  '\n' +
  ['react', 'react-dom', 'scheduler', 'lucide-react', '@fontsource-variable/inter', 'fflate']
    .map((pkg) => pkg + '\n' + read('node_modules/' + pkg + '/LICENSE'))
    .join('\n\n') +
  '\n\nB. Murmann, ADC Performance Survey 1997–2026\nhttps://github.com/bmurmann/ADC-survey\n' +
  read('data/SURVEY-LICENSE')
const opts = { minify: true, charset: 'utf8', target: 'es2022', legalComments: 'inline' }
const result = await build({
  ...opts,
  entryPoints: ['src/main.tsx', 'src/reader.worker.ts'],
  bundle: true,
  write: false,
  format: 'esm',
  splitting: true,
  outdir: 'bundle',
  metafile: true,
  define: { 'process.env.NODE_ENV': '"production"', STUDIO_LICENSES: JSON.stringify(licenses) },
  plugins: [
    {
      name: 'offline-data',
      setup(build) {
        // Embed the report stylesheet and plotting templates. Normalize
        // checkouts so the exported scripts have the same LF line endings.
        build.onLoad({ filter: /[\\/]templates[\\/].*\.(?:py|m|va|css)$/ }, ({ path }) => ({
          loader: 'text',
          contents: read(path).replaceAll('\r\n', '\n').trimEnd() + '\n',
        }))
        build.onLoad({ filter: /[\\/](?:survey|nssar)\.json$/ }, ({ path }) => {
          const rows = JSON.parse(read(path))
          const encoded = JSON.stringify(columns(rows))
          // Prove that every field and complete BibTeX string survive the transform.
          assert.deepEqual(unpack(JSON.parse(encoded)), rows)
          return {
            loader: 'js',
            resolveDir: resolve('scripts'),
            contents: "import {unpack} from './library.mjs';export default unpack(" + encoded + ')',
          }
        })
      },
    },
  ],
})
// Keep a single copy of DSP, parsers and circuit models. Link the two entries
// to the same module factory without dynamic imports or file:// requests.
const files = Object.entries(result.metafile.outputs)
const common = files.filter(([, v]) => !v.entryPoint)
assert.equal(common.length, 1)
assert.equal(common[0][1].imports.length, 0)
assert.equal(files.length, 3)
async function factory(entry) {
  const [key, info] = files.find(([, v]) => v.entryPoint === entry)
  if (entry) assert.deepEqual(info.imports, [{ path: common[0][0], kind: 'import-statement' }])
  const src = result.outputFiles.find((f) => f.path === resolve(key))
  const { code } = await transform(src.text, { ...opts, format: 'cjs' })
  return '((module,require)=>{' + code + '\nreturn module.exports})'
}
const prefix = '(()=>{const shared=' + (await factory(undefined)) + '({exports:{}});'
const entry = async (name) => (await factory(name)) + '({exports:{}},()=>shared)})()'
const worker = await entry('src/reader.worker.ts')
const js = await entry('src/main.tsx')
const font = readFileSync('node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2')
const css = [
  'theme',
  'base',
  'spectrum',
  'tools',
  'capture',
  'lab',
  'bench',
  'sarLab',
  'next',
  'tables',
  'benchmark',
  'designCompare',
]
  .map((x) => read('src/' + x + '.css'))
  .join('\n')
// Keep the distributable a single local file. Only the bundled application is
// compressed. Neither input files nor the compiled payload are ever cached.
const styles = (await transform(css, { loader: 'css', minify: true, target: 'es2022', charset: 'utf8' })).code
const sections = [styles, prefix, worker, js]
assert(!sections.some((s) => s.includes('\0')))
// Storing WOFF2 directly avoids a second Base64 expansion. The payload checksum
// covers the font and code together. Give the loader exact output sizes.
const payload = Buffer.concat([font, Buffer.from(sections.join('\0'))])
// The development-only encoder emits LZMA1 (lc=3, lp=0, pb=2) with a
// 2 MiB history window. Prove losslessness with the shipped decoder.
const compressed = Uint8Array.from(
  lzma.compress(new Uint8Array(payload.buffer, payload.byteOffset, payload.byteLength), 5),
)
const packed = encode(compressed)
const restored = decode(packed, compressed.length)
assert(!/[<>&]/.test(packed))
assert.deepEqual(restored, compressed)
const plain = new Uint8Array(payload.length)
assert(inflateBundle(restored, plain) && payload.equals(plain), 'Offline bundle verification failed')
const loader = await build({
  entryPoints: ['scripts/unpack.mjs'],
  define: {
    BUNDLE_BYTES: String(payload.length),
    FONT_BYTES: String(font.length),
    PACKED_SUM: String(adler32(compressed)),
    PLAIN_SUM: String(adler32(plain)),
  },
  bundle: true,
  write: false,
  minify: true,
  charset: 'utf8',
  target: 'es2022',
})
const icon = encodeURIComponent(read('src/logo.svg'))
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#185dff"><title>ADC Studio · 频谱分析</title>
<link rel="icon" href="data:image/svg+xml,${icon}"></head>
<body><div id="root"></div><noscript>请启用 JavaScript 使用 ADC Studio。</noscript>
<!-- ADC Studio, MIT. Source and build instructions: https://github.com/INCWUC/ADC-Studio
     Open Help for the full application, data, and third-party licenses. -->
<script id="studio-bundle" type="application/octet-stream" data-size="${compressed.length}">${packed}</script>
<script>${loader.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')}</script></body></html>`
if (Buffer.byteLength(html) > 750000) throw Error('Offline HTML exceeded 750,000 bytes. Inspect build size.')
writeFileSync('ADC Studio.html', html)
console.log('Built ADC Studio.html', Buffer.byteLength(html), 'bytes including the offline library and font.')

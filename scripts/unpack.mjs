// Synchronous local startup also works on file://, without a server, fetch,
// WebAssembly, or a browser-specific compression API.
import { inflateBundle } from '../_build/adc-boot.mjs'
import { decode, adler32 } from './codec.mjs'
const data = document.getElementById('studio-bundle')
const root = document.getElementById('root')
try {
  const compressed = decode(data.textContent, Number(data.dataset.size))
  if (adler32(compressed) !== PACKED_SUM) throw Error('Damaged input')
  const plain = new Uint8Array(BUNDLE_BYTES)
  if (!inflateBundle(compressed, plain) || adler32(plain) !== PLAIN_SUM) throw Error('Damaged output')
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const [css, shared, worker, main] = decoder.decode(plain.subarray(FONT_BYTES)).split('\0')
  if (!css || !shared || !worker || !main) throw Error('Invalid bundle')
  document.fonts.add(
    new FontFace('Inter', plain.subarray(0, FONT_BYTES), { weight: '100 900', display: 'swap' }),
  )
  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
  const app = document.createElement('script')
  app.workerSource = new Blob([shared, worker], { type: 'text/javascript' })
  app.textContent = shared + main
  data.remove()
  document.body.appendChild(app)
  app.remove()
} catch {
  root.textContent = 'ADC Studio 离线文件未能加载。请检查下载是否完整，并使用 Chrome 或 Edge 打开。'
}

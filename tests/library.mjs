// Verify the actual moon package payload without publishing or writing
// credentials. A public-API consumer runs the examples from its README.
import assert from 'node:assert/strict'
import { readFileSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { moon, runMoon } from '../scripts/moon.mjs'

const { version } = JSON.parse(readFileSync('package.json', 'utf8'))
runMoon('-C', 'moonbit', 'package')
const bytes = readFileSync('_build/publish/incwuc-adc_studio-' + version + '.zip')
const tree = unzipSync(bytes)
assert.deepEqual(Buffer.from(tree.LICENSE), readFileSync('LICENSE'))
const manifest = new TextDecoder().decode(tree['moon.mod'])
assert.ok(manifest.includes('name = "incwuc/adc_studio"') && manifest.includes('version = "' + version + '"'))
const root = realpathSync(tmpdir())
const directory = mkdtempSync(join(root, 'adc-studio-library-'))
try {
  for (const [name, data] of Object.entries(tree)) {
    assert.ok(
      /^(?:[a-z][a-z0-9_]*\/)*(?:[a-z][a-z0-9_]*\.mbt|moon\.pkg|moon\.mod|README\.mbt\.md|LICENSE)$/.test(
        name,
      ),
      name,
    )
    const path = join(directory, name)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, data, { flag: 'wx' })
  }
  const consumer = join(directory, 'readme_examples')
  mkdirSync(consumer)
  writeFileSync(
    join(consumer, 'moon.pkg'),
    'import { "incwuc/adc_studio", "moonbitlang/core/math", } for "test"\n',
  )
  const docs = new TextDecoder().decode(tree['README.mbt.md'])
  const examples = Array.from(docs.matchAll(/^```mbt test\r?\n([\s\S]*?)^```/gm), (m) => m[1])
  assert.ok(examples.length >= 2)
  writeFileSync(join(consumer, 'example_test.mbt'), examples.join('\n'))
  for (const target of ['js', 'wasm-gc']) {
    execFileSync(moon, ['test', '--target', target, '--deny-warn'], {
      cwd: directory,
      windowsHide: true,
      stdio: 'inherit',
    })
  }
  console.log(
    'Verified isolated module',
    version,
    bytes.length,
    'bytes,',
    Object.keys(tree).length,
    'files and',
    examples.length,
    'README examples',
  )
} finally {
  assert.equal(dirname(directory), root)
  assert.match(basename(directory), /^adc-studio-library-[a-z0-9]+$/i)
  assert.equal(realpathSync(directory), directory)
  rmSync(directory, { recursive: true, maxRetries: 5, retryDelay: 150 })
}

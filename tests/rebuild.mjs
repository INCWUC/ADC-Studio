import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Exercise the locked installation with no access to the workspace's existing
// node_modules. Never run npm ci in the working tree or touch its HTML.
const root = fileURLToPath(new URL('../', import.meta.url))
const artifact = 'ADC Studio.html'
const reference = readFileSync(join(root, artifact))
const npm = process.env.npm_execpath
assert(npm, 'Use npm run test:rebuild')
const base = realpathSync(tmpdir())
const dir = mkdtempSync(join(base, 'adc-studio-rebuild-'))
try {
  for (const item of [
    'moonbit',
    'browser',
    'moon.work',
    'third_party',
    'package.json',
    'package-lock.json',
    'tsconfig.json',
    'LICENSE',
    'src',
    'scripts',
    'data',
  ])
    cpSync(join(root, item), join(dir, item), { recursive: true })
  for (const args of [
    ['ci', '--offline', '--no-audit', '--no-fund'],
    ['run', 'check'],
    ['run', 'build'],
  ])
    execFileSync(process.execPath, [npm, ...args], { cwd: dir, stdio: 'inherit', windowsHide: true })
  const actual = readFileSync(join(dir, artifact))
  assert(
    reference.equals(actual),
    'Offline rebuild differs from the local HTML. Run npm run build and check the locked dependencies.',
  )
  console.log('Isolated offline rebuild matches all ' + actual.length + ' bytes.')
} finally {
  assert.equal(dirname(dir), base)
  assert.equal(realpathSync(dir), dir)
  rmSync(dir, { recursive: true, maxRetries: 5, retryDelay: 150 })
}

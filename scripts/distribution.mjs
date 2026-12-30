// Reproduce an offline distribution using only committed Git objects.
// No checkout, tag changes, upload, or access to the user's local records.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { unzipSync } from 'fflate'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const git = (...args) => execFileSync('git', args, { cwd: root, windowsHide: true, maxBuffer: 64 << 20 })
const ref = process.argv[2] ?? 'HEAD'
const commit = git('rev-parse', '--verify', '--end-of-options', ref + '^{commit}')
  .toString()
  .trim()
assert.match(commit, /^[a-f0-9]{40}$/)
const read = (path) => git('show', commit + ':' + path)
const { name, version } = JSON.parse(read('package.json'))
assert.equal(name, 'adc-studio')
assert.match(version, /^\d+\.\d+\.\d+$/)
if (/^v\d/.test(ref)) assert.equal(ref, 'v' + version, 'version and tag differ')
const id = 'ADC-Studio-v' + version
const bundle = git(
  'archive',
  '--format=zip',
  '--prefix=' + id + '/',
  commit,
  '--',
  '.',
  ':(exclude)ADC-Studio-v0.1.zip',
  ':(exclude)ADC-Studio-v0.2.zip',
  ':(exclude)ADC-Studio-v0.3.zip',
)
const files = unzipSync(bundle)
const file = (path) => {
  const data = files[id + '/' + path]
  assert(data?.length > 0, 'Missing ' + path)
  return Buffer.from(data)
}
for (const path of Object.keys(files)) {
  assert(path.startsWith(id + '/'))
  const relative = path.slice(id.length + 1)
  assert(!/^(?:test-results|node_modules|_build|\.git)\//.test(relative), relative)
  assert(!relative.endsWith('.zip'), relative)
}
const html = file('ADC Studio.html')
assert(html.equals(read('ADC Studio.html')))
assert(html.length <= 750000)
assert(file('moonbit/LICENSE').equals(file('LICENSE')))
for (const path of ['moonbit/moon.mod', 'browser/moon.mod']) {
  assert(
    file(path)
      .toString()
      .includes('version = "' + version + '"'),
    path,
  )
}
assert.equal(JSON.parse(file('package-lock.json')).packages[''].version, version)
for (const path of [
  'moon.work',
  'README.md',
  'README.en.md',
  'moonbit/README.mbt.md',
  'examples/Spectre_12bit.csv',
  'examples/ViVA_DOUT_EOC.vcsv',
])
  file(path)

const assets = [
  [id + '.html', html],
  [id + '.zip', bundle],
]
const hashes = assets
  .map(([path, data]) => createHash('sha256').update(data).digest('hex') + '  ' + path + '\n')
  .join('')
assets.push(['SHA256SUMS.txt', Buffer.from(hashes, 'ascii')])
let dir = root
for (const segment of ['test-results', 'dist-v' + version]) {
  dir = join(dir, segment)
  if (!lstatSync(dir, { throwIfNoEntry: false })) mkdirSync(dir)
  assert.equal(realpathSync(dir), dir, 'unexpected output path')
  assert(lstatSync(dir).isDirectory() && !lstatSync(dir).isSymbolicLink())
}
for (const [path, data] of assets) {
  const target = join(dir, path)
  const existing = lstatSync(target, { throwIfNoEntry: false })
  if (existing) {
    assert(
      existing.isFile() && !existing.isSymbolicLink() && readFileSync(target).equals(data),
      'Will not replace a different artifact at ' + target,
    )
  } else writeFileSync(target, data, { flag: 'wx' })
}
console.log(commit + ' -> ' + dir + '\n' + hashes.trimEnd())

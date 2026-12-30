// Run from the root of a full repository clone. Pass a tag or SHA as
// an optional argument. Categories portableModule and browserModule
// detail the moonbit total and must not be counted a second time.
// Measure the immutable Git tree, independent of line-ending conversion,
// untracked caches, the current diff and GitHub's language cache.
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
const git = (...args) =>
  execFileSync('git', args, { encoding: 'utf8', windowsHide: true, maxBuffer: 16 << 20 })
const baseline = 'a774b904544961c79f38d927d23903051eb636c4'
const rev = process.argv[2] ?? 'HEAD'
const commit = git('rev-parse', '--verify', '--end-of-options', rev + '^{commit}').trim()
const hasHistory = git('rev-parse', '--is-shallow-repository').trim() === 'false'
const paths = git('ls-tree', '-r', '-z', '-l', commit).split('\0').filter(Boolean)
const categories = {}
const blobs = []
function record(label, size) {
  const item = (categories[label] ??= { files: 0, bytes: 0 })
  item.files++
  item.bytes += size
}
for (const entry of paths) {
  const split = entry.indexOf('\t')
  const path = entry.slice(split + 1)
  const [, kind, id, bytes] = entry.slice(0, split).trim().split(/\s+/)
  if (kind !== 'blob') continue
  const size = Number(bytes)
  if (path.endsWith('.mbt')) {
    if (/_(?:wb)?test\.mbt$/.test(path) || path.startsWith('tests/')) {
      record('moonbitTests', size)
    } else {
      record('moonbit', size)
      if (path.startsWith('moonbit/')) record('portableModule', size)
      if (path.startsWith('browser/')) record('browserModule', size)
      blobs.push(id)
    }
  } else if (path.startsWith('src/') && path.endsWith('.d.ts')) record('declarations', size)
  else if (path.startsWith('src/') && /\.tsx?$/.test(path)) record('typescript', size)
  else if (path.startsWith('src/') && /\.[cm]?jsx?$/.test(path)) record('javascript', size)
  else if (path.endsWith('.css')) record('css', size)
  else if (path.startsWith('src/templates/')) record('exportTemplates', size)
  else if (path.startsWith('tests/')) record('externalTests', size)
  else if (path.startsWith('scripts/')) record('buildAndMaintenance', size)
  else if (path === 'ADC Studio.html') record('offlineHtml', size)
  else record('other', size)
}
// Count the literal lines in the JS interop bindings separately. Keep
// them in the MoonBit file total so all figures can be audited.
const data = execFileSync('git', ['cat-file', '--batch'], {
  input: blobs.join('\n') + (blobs.length ? '\n' : ''),
  maxBuffer: 16 << 20,
  windowsHide: true,
})
let pos = 0,
  foreignLines = 0,
  foreignBytes = 0
for (const id of blobs) {
  const end = data.indexOf(10, pos)
  const [hash, kind, size] = data.toString('ascii', pos, end).split(' ')
  assert.equal(id, hash)
  assert.equal(kind, 'blob')
  const next = end + 1 + Number(size)
  const text = data.toString('utf8', end + 1, next)
  for (const line of text.match(/^[ \t]*#\|[^\n]*(?:\n|$)/gm) ?? []) {
    foreignLines++
    foreignBytes += Buffer.byteLength(line)
  }
  pos = next + 1
}
assert.equal(pos, data.length)
const bytes = (k) => categories[k]?.bytes ?? 0
const implementation = bytes('moonbit') + bytes('typescript') + bytes('javascript')
const extended =
  implementation +
  bytes('css') +
  bytes('exportTemplates') +
  bytes('declarations') +
  bytes('buildAndMaintenance')
const percent = (value, total) => (total ? Number(((100 * value) / total).toFixed(3)) : null)
const report = {
  schema: 1,
  commit,
  baseline,
  commitsSinceBaseline: hasHistory
    ? Number(git('rev-list', '--count', baseline + '..' + commit).trim())
    : null,
  categories,
  implementationBytes: implementation,
  moonbitImplementationPercent: percent(bytes('moonbit'), implementation),
  jsLiteralLinesInMoonbit: foreignLines,
  jsLiteralBytesInMoonbit: foreignBytes,
  percentAfterReassigningJsLiterals: percent(bytes('moonbit') - foreignBytes, implementation),
  extendedSourceBytes: extended,
  extendedMoonbitPercent: percent(bytes('moonbit'), extended),
}
assert.equal(
  bytes('moonbit'),
  bytes('portableModule') + bytes('browserModule'),
  'unexpected production module',
)
assert(foreignBytes <= bytes('moonbit'))
console.log(JSON.stringify(report, null, 2))

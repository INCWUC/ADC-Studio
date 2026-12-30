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
    'import { "incwuc/adc_studio", "incwuc/adc_studio/wave", "moonbitlang/core/math", } for "test"\n',
  )
  const docs = new TextDecoder().decode(tree['README.mbt.md'])
  const examples = Array.from(docs.matchAll(/^```mbt test\r?\n([\s\S]*?)^```/gm), (m) => m[1])
  assert.ok(examples.length >= 3)
  writeFileSync(join(consumer, 'example_test.mbt'), examples.join('\n'))
  // Run actual repository fixtures as an external consumer of the extracted
  // module. No fixtures or generated test source are added to the package.
  const fixture = (name) => {
    const text = readFileSync(join('examples', name), 'utf8')
    const chunks = text.match(/[\s\S]{1,4096}/gu)
    assert(chunks?.length)
    return '[\n' + chunks.map((t) => JSON.stringify(t)).join(',\n') + '\n].join("")'
  }
  const loaded = `///|
test "standalone API reads the three archived Cadence exports" {
  let csv=@wave.parse(${fixture('Spectre_12bit.csv')},"auto")
  let bus=@wave.parse(${fixture('ViVA_DOUT_EOC.vcsv')},"auto")
  let diff=@wave.parse(${fixture('ViVA_Differential.csv')},"auto")
  let a=csv.suggest(1.0e7).unwrap().prepare(csv.cols).sample()
  let b=bus.suggest(1.0e7).unwrap().prepare(bus.cols).sample()
  let c=diff.suggest(1.0e7).unwrap().prepare(diff.cols).sample()
  let record=@adc_studio.Record::from_capture(a)
  assert_eq(record.samples.length(),1024)
  assert_eq(b.values.samples.length(),1024)
  for i in 0..<1024 {
    assert_eq(record.samples[i],b.values.samples[i])
    assert_true((a.timing.times[i]-b.timing.times[i]).abs()<1.0e-18)
  }
  let adc=record.spectrum(1024)
  assert_eq(adc.peak,83)
  assert_true((adc.sndr-73.833386).abs()<0.00001)
  let pair=@adc_studio.Record::from_capture(c).spectrum(1024)
  assert_true((pair.thd+80.0).abs()<0.000001)
}
`
  writeFileSync(join(consumer, 'capture_test.mbt'), loaded)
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
    'README examples plus three waveform fixtures',
  )
} finally {
  assert.equal(dirname(directory), root)
  assert.match(basename(directory), /^adc-studio-library-[a-z0-9]+$/i)
  assert.equal(realpathSync(directory), directory)
  rmSync(directory, { recursive: true, maxRetries: 5, retryDelay: 150 })
}

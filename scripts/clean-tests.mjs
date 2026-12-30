// Only remove named outputs of this repository's tests. Never walk directories.
import { lstatSync, readdirSync, realpathSync, unlinkSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = realpathSync(fileURLToPath(new URL('../', import.meta.url)))
const dir = path.join(root, 'test-results')
const info = lstatSync(dir, { throwIfNoEntry: false })
if (!info) process.exit(0)
if (!info.isDirectory() || info.isSymbolicLink() || realpathSync(dir) !== dir)
  throw Error('Unexpected test output path')
const files = new Set(
  (
    'v61-base.html v61-font-reference.html v61-broken.html v61-legacy4.html v61-legacy5.html v61-failure.png v61-preview-narrow.png ' +
    'v61-frames-narrow.png v61-records-small.png v61-replace-small.png v61-samples.csv v61-frames.csv ' +
    'v61-spectrum.csv v61-settings.json v61-filtered.csv v61-old.png v61-one.png v61-records.png ' +
    'v61-scrub.png v61-scrub-mobile.png v61-clipped.png v61-frames.png v61-segments-mobile.png ' +
    'v61-manager.png v61-replace-narrow.png v61-replace.png ' +
    'v6-alone.html v6-compact-mobile.png v6-compact.adcproj v6-custom.json v6-cyclic.csv ' +
    'v6-default.csv v6-default.json v6-error.png v6-errors.csv v6-failure.png ' +
    'v6-filtered.csv v6-fir-mobile.png v6-fir.csv v6-fir.png v6-grid.csv v6-imd.csv ' +
    'v6-imported.json v6-input.csv v6-legacy4.adcproj v6-legacy4.html ' +
    'v6-legacy5.adcproj v6-legacy5.html v6-mobile-probe.png v6-mobile.png v6-ns.png ' +
    'v6-ntf.json v6-params.png v6-probe.png v6-project.adcproj v6-repeat.csv v6-response.csv ' +
    'v6-response.png v6-restored.json v6-scan.csv v6-scan.png v6-selected.json v6-shared.csv ' +
    'v6-shared.json v6-sweep.png v6-tones-mobile.png v6-tones.png v6-transfer.png ' +
    'v6-trials.csv ' +
    'lab05.mjs v5-aligned.csv v5-budget.csv v5-calibration.png v5-cdac.png v5-codes.csv v5-decisions.csv ' +
    'v5-design.json v5-energy.csv v5-error.png v5-fit.json v5-full.adcproj v5-loaded.json v5-metrics.csv ' +
    'v5-mobile-array.png v5-mobile.png v5-net.scs v5-redundancy.png v5-sar.png v5-scope.csv v5-state.csv ' +
    'v5-switching.png v5-test.csv v5-train.csv v5-weights.csv v5-yield.csv v5-yield.png v5-yield.xlsx ' +
    'math.mjs scenarios.json parity.json source-stats.json sample0.mat sample1.mat million.csv ' +
    'ADC_TEST_FFT.png ADC_TEST_FFT_light.svg ADC_TEST_report.html ADC_TEST_samples.csv ADC_TEST_settings.json ' +
    'ADC_Survey_selection.csv adc_cdac.scs adc_stimulus.va cdac_layout.csv coherent.csv color.svg custom_report.html ' +
    'loop_state.csv noise_budget.csv ntf.json plot_adc.m plot_adc.py power.csv settling.csv report.png ' +
    'check.json check.m check.py check_samples.csv check_spectrum.csv check_twos.csv check_volts.csv ' +
    'timed_samples.csv mapped.csv mismatch.csv mixed.csv output-example.vcsv diagnosis.csv sweep.csv ' +
    'lab-report.html cadence-report.html PVT.xlsx paper.pdf paper.svg paper.png ' +
    'cursor.csv dc.csv sine.csv static.pdf static.png static.svg static.xlsx full.adcproj template.adcproj'
  ).split(' '),
)
const images =
  /^(?:test-(?:import|error)|bench-failure|lab-failure|cadence-(?:start|chart-390|entry-mobile|fft|final-1366|final-390|preview(?:-390|-1366)?|failed)|Delay(?:-mobile)?|PVT(?:-mobile)?|Diagnosis|PaperStudio|Paper-mobile|Linearity|Scope(?:-mobile)?|Project|Noise|Density-mobile|quality-(?:1440|390)-[a-z]+)\.png$/
let bytes = 0,
  n = 0
for (const entry of readdirSync(dir, { withFileTypes: true })) {
  if (!entry.isFile() || (!files.has(entry.name) && !images.test(entry.name))) continue
  const target = path.join(dir, entry.name)
  const stat = lstatSync(target)
  if (!stat.isFile() || stat.isSymbolicLink() || path.dirname(target) !== dir) continue
  unlinkSync(target)
  bytes += stat.size
  n++
}
console.log('Removed ' + n + ' generated test outputs (' + (bytes / 1e6).toFixed(2) + ' MB).')

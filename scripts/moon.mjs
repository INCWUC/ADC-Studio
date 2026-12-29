import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { existsSync, copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const exe = process.platform === 'win32' ? 'moon.exe' : 'moon'
const local = join(process.env.MOON_HOME || join(homedir(), '.moon'), 'bin', exe)
export const moon = process.env.ADC_MOON || (existsSync(local) ? local : exe)
export function runMoon(...args) {
  execFileSync(moon, args, { cwd: root, stdio: 'inherit', windowsHide: true })
}
runMoon('build', '--release', '--target', 'js', '--deny-warn')
// The compiler describes FixedArray as T[]. The browser ABI deliberately
// passes transferable typed arrays. Give that boundary its own declarations.
copyFileSync(
  join(root, '_build/js/release/build/incwuc/adc_studio_browser/web/web.js'),
  join(root, '_build/adc-kernel.mjs'),
)
// UI-only dependencies are lexical imports. They never become globals or
// enter the acquisition worker, and remain part of the same offline file.
const views = join(root, '_build/js/release/build/incwuc/adc_studio_browser/view/view.js')
const imports =
  "import * as ADCReact from 'react'\nimport {save as ADCSave} from '../src/files'\nimport {createPortal as ADCPortal} from 'react-dom'\nimport { icons as ADCIcons } from '../src/view-host'\n"
writeFileSync(join(root, '_build/adc-view.mjs'), imports + readFileSync(views, 'utf8'))
copyFileSync(
  join(root, '_build/js/release/build/incwuc/adc_studio_browser/boot/boot.js'),
  join(root, '_build/adc-boot.mjs'),
)

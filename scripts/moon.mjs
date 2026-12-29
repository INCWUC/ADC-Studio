import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { existsSync } from 'node:fs'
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

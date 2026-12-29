// Build the unmodified reference from the original Git objects in memory.
// No legacy production modules or generated reference bundles are checked in.
import { execFileSync } from 'node:child_process'
import { unzipSync } from 'fflate'
import { build } from 'esbuild'
import { posix } from 'node:path'
import { createRequire } from 'node:module'
export const baseline = 'a774b904544961c79f38d927d23903051eb636c4'
export async function reference() {
  const files = unzipSync(
    execFileSync('git', ['archive', '--format=zip', baseline, 'src', 'data', 'scripts'], {
      windowsHide: true,
      maxBuffer: 16 << 20,
    }),
  )
  const modules = [
    'dsp',
    'data',
    'models',
    'cadence',
    'capture',
    'measure',
    'density',
    'densityPlot',
    'sarCore',
    'sarFit',
    'sarSwitch',
    'fir',
    'tones',
    'nsLoop',
    'scope',
    'benchmark',
    'survey',
    'literature',
    'mapPlot',
    'figure',
    'diagnostics',
    'project',
    'workbook',
  ]
  const result = await build({
    stdin: {
      contents:
        modules.map((m) => 'export * from "./src/' + m + '"').join('\n') + '\nexport {toCSV} from "./src/ui"',
      resolveDir: process.cwd(),
    },
    target: 'node22',
    bundle: true,
    platform: 'node',
    external: ['react', 'react-dom', 'lucide-react'],
    format: 'cjs',
    write: false,
    plugins: [
      {
        name: 'tagged-source',
        setup(ctx) {
          ctx.onResolve({ filter: /^\./ }, (args) => {
            const f = posix.join(posix.dirname(args.importer), args.path)
            for (const path of [f, f + '.ts', f + '.tsx'])
              if (Object.hasOwn(files, path)) return { path, namespace: 'tag' }
            throw Error('Reference path not in v0.8.0: ' + f)
          })
          ctx.onLoad({ filter: /.*/, namespace: 'tag' }, ({ path }) => ({
            contents: files[path],
            resolveDir: process.cwd(),
            loader: path.endsWith('.json') ? 'json' : path.endsWith('tsx') ? 'tsx' : 'ts',
          }))
        },
      },
    ],
  })
  const mod = { exports: {} }
  // The checked-in baseline hash is the only source of code.
  new Function('module', 'exports', 'require', result.outputFiles[0].text)(
    mod,
    mod.exports,
    createRequire(import.meta.url),
  )
  return mod.exports
}

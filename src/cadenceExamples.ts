// Synthetic transient captures for the offline quick-start. No proprietary design data.
import type { Format } from './cadence'
export const examples = [
  { fmt: 'spectre', name: 'Spectre_12bit.csv', label: 'Spectre CSV', sub: '共用时间轴 · 12 位码字' },
  { fmt: 'viva', name: 'ViVA_Differential.csv', label: 'ViVA CSV', sub: '差分输出 · 独立 X/Y 列' },
  { fmt: 'vcsv', name: 'ViVA_DOUT_EOC.vcsv', label: 'ViVA VCSV', sub: '12 位总线 · EOC 时钟' },
] as const
export function cadenceSample(kind: Format) {
  const n = 1024,
    rows: string[] = [],
    m = 83
  const phase = (i: number) => (2 * Math.PI * m * i) / n
  const code = (i: number) => Math.floor(2048 * (1 + 0.95 * Math.sin(phase(i))))
  const sec = (ns: number) => (ns * 1e-9).toExponential(10)
  if (kind === 'spectre') {
    rows.push('time (s),"/DOUT<11:0>"')
    for (let i = 0; i < n; i++) rows.push(sec(i * 100 + 20) + ',' + code(i))
  } else if (kind === 'viva') {
    const names = ['/VOUTP', '/VOUTN', '/CLK']
    rows.push(names.flatMap((a) => ['"' + a + ' X"', '"' + a + ' Y"']).join(','))
    for (let i = 0; i < n; i++) {
      const diff = 0.8 * Math.sin(phase(i)) + 0.00008 * Math.sin(2 * phase(i) + 0.4)
      const p = (0.6 + 0.5 * diff).toPrecision(15),
        q = (0.6 - 0.5 * diff).toPrecision(15)
      const clock = [0, 0, 1.2, 1.2, 0]
      for (let j = 0; j < 5; j++) {
        rows.push(
          [
            sec(i * 100 + [0, 3, 14, 51, 95][j]),
            p,
            sec(i * 100 + [0, 4, 9, 53, 93][j]),
            q,
            sec(i * 100 + [0, 19, 21, 69, 71][j]),
            clock[j],
          ].join(','),
        )
      }
    }
  } else {
    const order = [0, 3, 7, 10, 4, 1, -1, 11, 2, 9, 5, 6, 8]
    const names = order.map((k) => (k === -1 ? '/EOC' : '/DOUT<' + k + '>'))
    rows.push(';Version, 1, 0', ';' + names.join(';'))
    for (const entry of ['X, Y', 'Re, Re', 'time, V', 'ns, V'])
      rows.push(';' + order.map(() => entry).join(';'))
    // The clock has a separate time grid and more samples than the data.
    for (let j = 0; j < 4 * n; j++) {
      const fields = order.flatMap((k) => {
        const i = Math.floor(j / 4)
        if (k < 0)
          return [String(i * 100 + [18, 22, 48, 52][j % 4]), j % 4 === 1 || j % 4 === 2 ? '1.2' : '0']
        const z = Math.floor(j / 2)
        if (z >= n) return ['', '']
        return [String(z * 100 + (j % 2 ? 97 : 1) + k * 0.125), code(z) & (1 << k) ? '1.2' : '0']
      })
      rows.push(fields.join(','))
    }
  }
  return rows.join('\r\n') + '\r\n'
}

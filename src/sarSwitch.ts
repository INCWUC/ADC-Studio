import { type Network, type Strategy, quantize } from './sarCore'
import { type Dataset } from './cadence'
import { type Lane, laneValue, timeAt } from './scope'

export type SwitchStep = {
  vp: number
  vn: number
  diff: number
  cm: number
  code: number
  decision: number
  energy: number
  charge: number[]
  state: string[]
}
export const patternItems: [string, string][] = [
  ['mcs', 'M → 低 / 高'],
  ['mono', '高 → 单侧低'],
  ['up', '低 → 单侧高'],
  ['split', '双半阵列'],
  ['hold', '保持原位'],
]
const pins = (v: number) => (v === 0 ? '0' : v === 0.5 ? 'M' : '1')
// Charge entering each bottom-plate port, including reconnecting a node to a
// new source. All voltages here are settled states. fF * V = fC.
export function switching(a: Network, mode: Strategy, input = a.c.input, record = true) {
  const { n, c, group, p, m, M } = a,
    V = c.vref
  const greedy = mode === 'conventional' || mode === 'vcm'
  const rule = mode === 'custom' ? c.pattern : (Array(n).fill(mode) as string[])
  const init = (i: number, positive: boolean) =>
    rule[i] === 'conventional' ? Number(positive) : rule[i] === 'mono' ? 1 : rule[i] === 'up' ? 0 : 0.5
  const sides = [p, m].map((d, j) => {
    const ports = d.caps.flatMap((cap, i) =>
      rule[i] === 'split'
        ? [
            { i, cap: cap / 2, v: 1 },
            { i, cap: cap / 2, v: 0 },
          ]
        : [{ i, cap, v: init(i, j === 0) }],
    )
    const span = mode === 'conventional' ? input : mode === 'vcm' ? input / 2 : input - 0.5
    return { d, ports, top: V * (0.5 + (j ? -span : span)), node: new Float64Array(c.sections) }
  })
  const q = [0, 0, 0],
    rows: SwitchStep[] = []
  const set = (i: number, bit: boolean, reset = false) => {
    for (let side = 0; side < 2; side++) {
      const { ports, d, node } = sides[side]
      const low = side === 0 ? bit : !bit
      const target = reset
        ? init(i, side === 0)
        : rule[i] === 'mono'
          ? low
            ? 0
            : 1
          : rule[i] === 'up'
            ? low
              ? 0
              : 1
            : rule[i] === 'hold'
              ? 0.5
              : low
                ? 0
                : 1
      let injection = 0
      for (const x of ports) if (x.i === i) injection += x.cap * (target - x.v) * V
      if (injection === 0) continue
      for (let k = 0; k < node.length; k++) node[k] = injection * d.inv[k][group[i]]
      sides[side].top += node[0]
      // Include the grounded plates of the dummy and fixed shunts in Q0.
      q[0] -= d.dummy * node[node.length - 1] + c.top * node[0] + (injection * c.bottom) / 100
      for (let k = 1; k < node.length; k++) q[0] -= c.bridgePar * node[k]
      for (const x of ports) {
        const old = x.v
        if (x.i === i) x.v = target
        q[x.v * 2] += x.cap * ((x.v - old) * V * (1 + c.bottom / 100) - node[group[x.i]])
      }
    }
  }
  const energy = () => V * (q[2] + 0.5 * q[1])
  let word = 0
  for (let i = 0; i < n; i++) {
    if (greedy) set(i, true)
    const vp = sides[0].top,
      vn = sides[1].top
    const yes = vp >= vn - 1e-12
    if (yes) word += c.weights[i]
    if (greedy && !yes) set(i, false, true)
    if (!greedy && i !== n - 1) set(i, yes)
    if (record) {
      const state = c.weights.map((_, j) =>
        sides
          .map((s) =>
            s.ports
              .filter((x) => x.i === j)
              .map((x) => pins(x.v))
              .join(''),
          )
          .join('/'),
      )
      rows.push({
        vp,
        vn,
        diff: vp - vn,
        cm: (vp + vn) / 2,
        decision: Number(yes),
        code: quantize(word, M),
        energy: energy(),
        charge: q.slice(),
        state,
      })
    }
  }
  return { rows, energy: energy(), q, code: quantize(word, M) }
}
export type AlignOptions = {
  clk: number
  vp: number
  vn: number
  bit: number
  level: number
  delay: number
  skip: number
  fall: boolean
}
function lane(d: Dataset, id: number): Lane {
  const col = d.cols[id],
    axis = d.cols[col?.clockOf ?? -1]
  if (
    !col ||
    !axis ||
    axis.v.length !== col.v.length ||
    !axis.v.every((x, i) => Number.isFinite(x) && (!i || x >= axis.v[i - 1]))
  )
    throw Error('请检查信号列及对应的单调时间轴。')
  return {
    id,
    name: col.name,
    t: axis.v,
    v: col.v,
    scale: axis.scale || 1,
    unit: 'V',
    bus: false,
    hold: col.kind === 'logic' || col.kind === 'bus',
  }
}
export function alignTrace(data: Dataset, s: AlignOptions, n: number) {
  const clk = lane(data, s.clk),
    vp = lane(data, s.vp),
    vn = lane(data, s.vn),
    bit = s.bit < 0 ? null : lane(data, s.bit)
  if (new Set([s.clk, s.vp, s.vn, s.bit]).size !== 4) throw Error('时钟、两路顶板与判决信号必须独立。')
  const rows: { time: number; vp: number; vn: number; decision?: number }[] = []
  let skip = s.skip
  for (let j = 1; j < clk.v.length && rows.length < n; j++) {
    const x = clk.v[j - 1],
      y = clk.v[j]
    if (!Number.isFinite(x + y)) throw Error('时钟有无效电平。')
    if (!(s.fall ? x >= s.level && y < s.level : x < s.level && y >= s.level)) continue
    if (skip-- > 0) continue
    const t = timeAt(clk, j - 1)
    const time =
      (clk.hold ? timeAt(clk, j) : t + ((timeAt(clk, j) - t) * (s.level - x)) / (y - x)) + s.delay * 1e-9
    const p = laneValue(vp, time),
      m = laneValue(vn, time),
      b = bit ? laneValue(bit, time) : 0
    if (!Number.isFinite(p + m + b)) throw Error('取样超出有效范围或存在无效电平，请调整延时。')
    rows.push({ time, vp: p, vn: m, decision: bit ? Number(b >= s.level) : undefined })
  }
  if (rows.length !== n)
    throw Error('有效判决沿只有 ' + rows.length + ' 个，需要 ' + n + ' 个。请检查起点、阈值与边沿。')
  return rows
}
export function alignmentExample(rows: SwitchStep[]) {
  const lines = ['time_ns,CLK,VP,VN,DEC']
  rows.forEach((r, i) => {
    for (const [j, b] of [
      [0, 0],
      [1, 0],
      [3, 1],
      [6, 1],
      [8, 0],
    ])
      lines.push([i * 10 + j, b, r.vp, r.vn, r.decision].join(','))
  })
  return lines.join('\n')
}

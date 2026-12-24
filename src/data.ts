import { Unzlib } from 'fflate'
export type Column = {
  name: string
  v: Float64Array
  unit?: string
  clockOf?: number
  kind?: 'time' | 'logic' | 'bus' | 'real'
  scale?: number
  binary?: Float64Array
  binaryWidth?: number
  hex?: Float64Array
  packedWidth?: number
  source?: string
  implicit?: boolean
}
export const maxSamples = 2 ** 21
const maxCells = 5_000_000

// MATLAB Level-5 real, dense numeric vectors and matrices, including miCOMPRESSED.
export function parseMat(bytes: Uint8Array): Column[] {
  const aligned = (n: number) => Math.ceil(n / 8) * 8
  if (bytes.length < 128 || bytes[126] !== 73 || bytes[127] !== 77 || bytes[125] !== 1)
    throw Error('支持小端 MATLAB v5–v7.2 实数矩阵。v7.3 或结构体请另存为 CSV。')
  const columns: Column[] = []
  let inflated = 0,
    cells = 0
  function parse(b: Uint8Array, offset: number, compressed = false) {
    const d = new DataView(b.buffer, b.byteOffset, b.byteLength)
    const tag = (at: number) => {
      if (at + 8 > d.byteLength) throw Error('MAT 数据块不完整。')
      const type = d.getUint16(at, true),
        small = d.getUint16(at + 2, true)
      const len = small || d.getUint32(at + 4, true),
        start = at + (small ? 4 : 8)
      if (start + len > d.byteLength || small > 4) throw Error('MAT 文件结构不兼容。')
      return { type, start, len, end: at + (small ? 8 : 8 + (type === 15 ? len : aligned(len))) }
    }
    while (offset + 8 <= d.byteLength) {
      const item = tag(offset)
      if (item.type === 15) {
        if (compressed) throw Error('不支持嵌套压缩。')
        const parts: Uint8Array[] = []
        let size = 0
        const z = new Unzlib((chunk) => {
          size += chunk.length
          inflated += chunk.length
          if (inflated > 48 * 1024 * 1024) throw Error('解压后超过 48 MB。')
          parts.push(chunk)
        })
        for (let j = 0; j < item.len; j += 8192)
          z.push(b.subarray(item.start + j, item.start + Math.min(item.len, j + 8192)), j + 8192 >= item.len)
        const all = new Uint8Array(size)
        let k = 0
        for (const x of parts) {
          all.set(x, k)
          k += x.length
        }
        parse(all, 0, true)
      } else if (item.type === 14 && item.len >= 48) {
        const flags = tag(item.start),
          dims = tag(flags.end),
          name = tag(dims.end),
          mask = d.getUint32(flags.start, true),
          cl = mask & 255
        if (cl >= 6 && cl <= 15 && !(mask & 2048) && dims.len === 8) {
          const data = tag(name.end)
          const rows = d.getUint32(dims.start, true),
            cols = d.getUint32(dims.start + 4, true)
          const key = new TextDecoder().decode(b.subarray(name.start, name.start + name.len))
          const isRow = rows === 1 || (rows < 64 && cols >= 64),
            n = isRow ? cols : rows,
            count = isRow ? rows : cols
          const sizes = [0, 1, 1, 2, 2, 4, 4, 4, 0, 8, 0, 0, 8, 8],
            size = sizes[data.type]
          if (n >= 64 && size && n * count * size === data.len) {
            cells += n * count
            if (n > maxSamples || count > 128 || cells > maxCells)
              throw Error('MAT 数组过大，请先减少行数或变量。')
            const value = (i: number) => {
              switch (data.type) {
                case 1:
                  return d.getInt8(i)
                case 2:
                  return d.getUint8(i)
                case 3:
                  return d.getInt16(i, true)
                case 4:
                  return d.getUint16(i, true)
                case 5:
                  return d.getInt32(i, true)
                case 6:
                  return d.getUint32(i, true)
                case 7:
                  return d.getFloat32(i, true)
                case 9:
                  return d.getFloat64(i, true)
                case 12:
                  return Number(d.getBigInt64(i, true))
                case 13:
                  return Number(d.getBigUint64(i, true))
                default:
                  return NaN
              }
            }
            for (let j = 0; j < count; j++) {
              const v = new Float64Array(n)
              for (let k = 0; k < n; k++)
                v[k] = value(data.start + size * (isRow ? k * rows + j : j * rows + k))
              columns.push({ name: count === 1 ? key : key + ' [' + (j + 1) + ']', v })
            }
          }
        }
      }
      offset = item.end
    }
  }
  parse(bytes, 128)
  if (!columns.length) throw Error('未找到包含 64 个以上样本的二维实数数组。')
  return columns
}

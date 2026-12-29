// JS entrypoints built from browser/web. Keep the interchange types at the boundary.
declare module '*/adc_studio_browser/web/web.js' {
  export function dbp(value: number): number
  export function amp(db: number): number
  export function offsetCode(value: number, bits: number): number
  export function planFft(n: number): (re: Float64Array, im: Float64Array) => boolean
}

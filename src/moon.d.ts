// JS entrypoints built from browser/web. Keep the interchange types at the boundary.
declare module '*/adc-kernel.mjs' {
  export function dbp(value: number): number
  export function amp(db: number): number
  export function offsetCode(value: number, bits: number): number
  export function planFft(n: number): (re: Float64Array, im: Float64Array) => boolean

  export function windowCoefficients(s: string): number[]
  export function peakOffset(s: string, power: Float64Array, k: number, n: number): number
  type Trend = { slope: number; fit: number; groups: number }
  export function noiseTrend(
    x: Float64Array,
    mask: Int16Array,
    df: number,
    first: number,
    stop: number,
    max: number,
  ): Trend
  export function analyzeSpectrum(
    x: Float64Array,
    n: number,
    fs: number,
    window: string,
    osr: number,
    orders: number,
    frames: number,
    dc: number,
    radius: number,
    search: string,
    fin: number,
  ):
    | undefined
    | {
        spectrum: Float64Array<ArrayBuffer>
        power: Float64Array<ArrayBuffer>
        segments: Omit<import('./dsp').FrameResult, 'time' | 'endTime'>[]
        tones: import('./dsp').Tone[]
        spurs: { bin: number; freq: number; db: number; dbc: number; order: number }[]
        density: number
        noise_db: number
        integrated_rms: number
        global_peak: number
        enob: number
        sndr: number
        snr: number
        sfdr: number
        thd: number
        floor: number
        enbw: number
        df: number
        last: number
        half: number
        peak: number
        dc: number
        min: number
        max: number
        clip: number
        leakage: boolean
        drift: number
        trend: Trend
        slope_lo: number
        slope_hi: number
        offset_bins: number
        reason: string
      }
}

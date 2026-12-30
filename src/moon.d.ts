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

  export function demoValues(mode: number): Float64Array<ArrayBuffer>
  export function normal(seed: number): () => number

  export function histogram(samples: Float64Array, bits: number): Float64Array<ArrayBuffer> | undefined
  export function staticDNL(
    counts: Float64Array,
  ):
    | { dnl: Float64Array<ArrayBuffer>; inl: Float64Array<ArrayBuffer>; mean: number; missing: number }
    | undefined
  export function exampleCounts(bits: number, mode: string): Float64Array<ArrayBuffer> | undefined
  export function measureDensity(
    count: Float64Array,
    o: import('./density').DensityOptions,
    valid: boolean,
  ):
    | undefined
    | {
        count: Float64Array<ArrayBufferLike>
        percent: Float64Array<ArrayBuffer>
        transition: Float64Array<ArrayBuffer>
        inl: Float64Array<ArrayBuffer>
        dnl: Float64Array<ArrayBuffer>
        expected: Float64Array<ArrayBuffer>
        first: number
        last: number
        lo: number
        hi: number
        total: number
        full: boolean
        lsb: number
        mean: number
        sigma: number
        empty: number[]
        suspect: number[]
        wide: number[]
        dMin: number
        dMax: number
        iMin: number
        iMax: number
        dPeak: number
        iPeak: number
        offset: number
        gain: number
        minExpected: number
        qualified: boolean
        grade: (x: number, limit: number) => '需复核' | '未达标' | '达标'
        status: string
      }

  type Plan = import('./fir').FirPlan
  type Decimation = { samples: Float64Array<ArrayBuffer>; counts: number[]; delay: number; first: number }
  export function halfband(n: number): Float64Array<ArrayBuffer> | undefined
  export function autoFactor(osr: number): number
  export function minimumInput(p: Plan): number
  export function firResponse(p: Plan):
    | {
        b: Float64Array<ArrayBuffer>
        ripple: number
        rejection: number
        pass: number
        stop: number
        curve: Float64Array<ArrayBuffer>
        delay: number
      }
    | undefined
  export function decimate(x: Float64Array, p: Plan): Decimation | undefined
  export function outputTimes(
    y: Decimation,
    fs: number,
    start: number,
    factor: number,
  ): Float64Array<ArrayBuffer> | undefined

  type TonePlan = import('./tones').TonePlan
  type Band = { lo: number; hi: number; w: number }
  export function toneBounds(
    df: number,
    dc: number,
    last: number,
    half: number,
    radius: number,
    p: TonePlan,
  ): Band
  export function twoToneSamples(): Float64Array<ArrayBuffer>
  export function measureTones(
    power: Float64Array,
    fs: number,
    n: number,
    window: string,
    band: Band,
    p: TonePlan,
  ): Band & {
    freq: number[]
    products: (import('./tones').Product & { db: number; dbc: number })[]
    weak: boolean
    total: number
    noise: number
    spurBin: number
    spur: number
    sndr: number
    sfdr: number
    imd2: number
    imd3: number
    reference: number
  }

  type WaveData = {
    format: 'vcsv' | 'viva' | 'table' | 'spectre'
    rows: number
    notices: string[]
    implicit: boolean
    cols: {
      name: string
      v: Float64Array
      kind: 'time' | 'real' | 'logic' | 'bus'
      clock: number
      scale: number
      unit: string
      binary: Float64Array
      hex: Float64Array
      binary_width: number
      packed: number
    }[]
  }
  export function waveReader(format: string): { push: (s: string) => string; finish: () => WaveData }
  export function parseWave(text: string, format: string): WaveData
  export function timeUnit(s: string): number
  export function isTime(s: string): boolean

  type SamplePlan = import('./capture').CaptureSettings
  type Signal = {
    name: string
    t: Float64Array
    v: Float64Array
    scale: number
    hold: boolean
    low: number
    high: number
  }
  type Timeline = {
    times: Float64Array<ArrayBuffer>
    row0: number
    fs: number
    minPeriod: number
    maxPeriod: number
    worstEdge: number
    deltaPct: number
  }
  type RawColumn = import('./data').Column
  type ChannelInfo = import('./capture').Channel
  export function channelInfo(c: RawColumn, id: number): ChannelInfo
  export function describeChannels(
    cols: RawColumn[],
    fs: number,
    win: string,
  ): Pick<import('./capture').FileInfo, 'channels' | 'initial' | 'buses'> | undefined
  export function signalIds(channels: ChannelInfo[], s: SamplePlan): number[]
  export function timeAxis(channels: ChannelInfo[], time: number, id: number): number
  export function signalWave(
    cols: RawColumn[],
    channels: ChannelInfo[],
    s: SamplePlan,
    id: number,
    clock: boolean,
  ): import('./capture').SelectedSignal
  export function channelStats(
    data: Float64Array,
    time: boolean,
    scale: number,
  ): { min: number; max: number; fs: number; bad: number; duplicates: number }
  export function lower(x: Float64Array, v: number, after?: boolean): number
  export function checkTimes(t: Float64Array, name: string): string
  export function countTransitions(
    w: Signal,
    p: SamplePlan,
    times: Float64Array,
    start: number,
    step: number,
    hits: Uint32Array,
  ): void
  export function checkSelection(p: SamplePlan, ids: number[], clock: number): string
  type CaptureData = {
    coverage: { tolerance: number; first: number; last: number; shared: boolean; start: number; end: number }
    flags: import('./capture').InspectResult['flags']
    timing: Timeline
    values: {
      samples: Float64Array<ArrayBuffer>
      firstRaw: number
      minimum: number
      maximum: number
      dc: number
      clip: number
      maxGap: number
      near: number
      firstClip: number
      firstNear: number
      maxGapAt: number
    }
  }
  export function captureData(
    waves: Signal[],
    clock: Signal,
    p: SamplePlan,
    o: {
      ids: number[]
      channels: import('./capture').Channel[]
      notices: string[]
      time: number
      n: number
      first: number
      last: number
      has_first: boolean
      has_last: boolean
    },
  ): {
    data: CaptureData
    axis: string
    signal: string
    description: string
    warnings: string[]
    channels: string[]
    n: number
  }
  export function previewRange(
    capture: CaptureData,
    position: number,
  ): { start: number; left: number; right: number }

  export function previewWave(
    w: Signal[],
    p: SamplePlan,
    clock: boolean,
    timing: Timeline,
    samples: Float64Array,
    start: number,
    left: number,
    right: number,
    tol: number,
  ): {
    points: import('./capture').InspectResult['points']
    time: number[]
    value: number[]
    events: number[]
    step: boolean
    approx: boolean
  }
  export function previewEnvelope(w: Signal, begin: number, end: number): { time: number[]; value: number[] }

  type SarConfig = import('./sarCore').SarConfig
  type Coeff = import('./sarCore').Coeff
  type SarNetwork = {
    c: SarConfig
    M: number
    n: number
    group: number[]
    units: number[]
    p: {
      caps: number[]
      dummy: number
      bridges: number[]
      inv: number[][]
      mat: number[][]
      weights: number[]
      total: number
    }
    m: {
      caps: number[]
      dummy: number
      bridges: number[]
      inv: number[][]
      mat: number[][]
      weights: number[]
      total: number
    }
    actual: number[]
    area: number
    decay: number
    shift: number[]
  }
  export function buildSar(config: SarConfig, seed: number): Omit<SarNetwork, 'M'> | undefined
  export function defaultSar(): SarConfig
  export function presetWeights(bits: number, extra: number): number[]
  export function quantize(v: number, levels: number): number
  export function convertSar(
    a: SarNetwork,
    x: number,
    keep: boolean,
    log: ((v: import('./sarCore').Step) => void) | undefined,
    noisy: boolean,
    noise: (() => number) | undefined,
  ): {
    mask: number
    word: number
    code: number
    dac: number
    residual: number
  }
  export function reconstruct(mask: number, c: Coeff): number
  export function transferSar(
    a: SarNetwork,
    c: Coeff,
  ):
    | undefined
    | {
        width: Float64Array<ArrayBuffer>
        dnl: Float64Array<ArrayBuffer>
        inl: Float64Array<ArrayBuffer>
        missing: number
        dPeak: number
        iPeak: number
        reversals: number
      }
  export function redundancy(a: SarNetwork): {
    rows: {
      nominal: number
      overlap: number
      tail: number
      step: number
      early: number
      late: number
      bound: number
      margin: number
      required: number
    }[]
    integer: boolean
    gaps: number[]
  }
  export function yieldRow(
    c: SarConfig,
    i: number,
  ):
    | undefined
    | {
        seed: number
        dnl: number
        inl: number
        missing: number
        reversals: number
        pass: boolean
      }
  export function sarStream(
    a: SarNetwork,
    n: number,
  ): undefined | { samples: Float64Array<ArrayBuffer>; residual: Float64Array<ArrayBuffer> }

  type Records = import('./sarFit').Records
  export function sarRecords(a: SarNetwork, n: number, sine: boolean): Records | undefined
  export function readDecisions(
    a: SarNetwork,
    cols: { name: string; values: Float64Array; axis: number; scale: number }[],
    needRef: boolean,
    name: string,
  ): Records
  export function sarIssue(c: SarConfig): string
  export function validCoefficients(c: Coeff, n: number): boolean
  export function trainingRows(a: SarNetwork, r: Records): (number | string)[][]
  export function calibrate(a: SarNetwork, r: Records, onlyLs: boolean): Coeff | undefined
  export function reconstructed(a: SarNetwork, r: Records, c: Coeff): Float64Array<ArrayBuffer>
  export function errorRms(r: Records, c: Coeff): number

  type Lane = Required<import('./scope').Lane>
  export function outputValues(x: Float64Array, bits: number): Float64Array
  export function lanePlan(
    channels: import('./capture').Channel[],
    used: number[],
    mode: string,
    time: number,
    clock: number,
    edge: boolean,
  ): {
    id: number
    name: string
    unit: string
    bus: boolean
    digital: boolean
    main: boolean
    required: boolean
  }[]
  export function scopeWindow(
    l: Lane,
    start: number,
    fs: number,
    edge: boolean,
  ): { a: number; b: number } | undefined
  export function scopeLower(lane: Lane, t: number, after: boolean): number
  export function laneValue(lane: Lane, t: number): number
  export function observedMargins(lanes: Lane[], t: number): number[]
  export function displayIndices(l: Lane, t0: number, t1: number, w: number): number[]
  export function alignTrace(
    clock: Lane,
    vp: Lane,
    vn: Lane,
    bit: Lane,
    present: boolean,
    n: number,
    skip: number,
    fall: boolean,
    threshold: number,
    ns: number,
  ): { time: number; vp: number; vn: number; decision: number }[]
  export function switching(
    a: SarNetwork,
    s: string,
    input: number,
    record: boolean,
  ): { rows: import('./sarSwitch').SwitchStep[]; energy: number; q: number[]; code: number }

  type Sweep = import('./measure').DelayOptions
  type Trial = {
    samples: Float64Array
    sndr: number
    enob: number
    sfdr: number
    peak: number
    transitions: number
    near: number
    clip: number
    deltaPct: number
    warning: string
    reason: string
  }
  type Delay = Required<import('./measure').DelayRow>
  type Limit = import('./measure').Limits
  export function delayCount(o: Sweep): number
  export function choosePlateau(
    rows: Delay[],
    tolerance: number,
    digital: boolean,
  ): import('./measure').Plateau | undefined
  export function scanDelays(
    o: Sweep,
    digital: boolean,
    read: (i: number, phase: number) => Trial,
    progress: (i: number) => void,
  ): Delay[]
  export function grade(
    v: Limit,
    clip: number,
    unstable: boolean,
    limits: Limit,
  ): '达标' | '未达标' | '需复核'
  export function statistics(x: number[]): {
    count: number
    average: number
    sigma: number
    min: number
    index: number
  }

  export function coherent(
    fs: number,
    n: number,
    target: number,
  ):
    | {
        m: number
        fin: number
        time: number
        df: number
        neighbors: number[]
      }
    | undefined
  export function adcFom(
    sndr: number,
    bw: number,
    power: number,
  ): {
    bits: number
    schreier: number
    walden: number
  }
  export function budget(
    enob: number,
    fspp: number,
    bw: number,
    osr: number,
    temp: number,
    freq: number,
  ): {
    target: number
    e: number
    fs: number
    jitter: number
    kT: number
  }
  export function settling(
    fs: number,
    bits: number,
    allocation: number,
  ): {
    duration: number
    tauMax: number
    bandwidth: number
  }
  export function basicSar(
    bits: number,
    value: number,
  ): { trial: number; code: number; keep: boolean; dac: number; error: number }[]
  export function capArray(
    bits: number,
    cu: number,
    sigma: number,
    parasitic: number,
    topology: string,
    seed: number,
    label: string,
    percent: number,
  ):
    | {
        physical: number[]
        topN: number
        lsb: number
        transfer: Float64Array<ArrayBuffer>
        dnl: Float64Array<ArrayBuffer>
        inl: Float64Array<ArrayBuffer>
        sum: number
        total: number
        step: number
        dmy: number
        bridge: number
      }
    | undefined
  export function cdacStream(t: Float64Array, bits: number): Float64Array<ArrayBuffer> | undefined
  export function centroid(bits: number):
    | {
        grid: string[]
        rows: number
        cols: number
      }
    | undefined
  export function switchTrace(
    bits: number,
    input: number,
    vref: number,
    cu: number,
    mcs: boolean,
  ): { vp: number; vn: number; code: number; work: number; keep: boolean; delta: number }[]

  type RootPoint = import('./models').RootPoint
  export function poly(roots: RootPoint[]): number[]
  export function ntfPower(z: RootPoint[], p: RootPoint[], f: number): number
  export function ntfResponse(
    z: RootPoint[],
    p: RootPoint[],
    osr: number,
    bits: number,
  ): {
    mag: Float64Array<ArrayBuffer>
    phase: Float64Array<ArrayBuffer>
    peak: number
    noise: number
    sqnr: number
    num: number[]
    den: number[]
  }
  export function designPreset(order: number): import('./nsLoop').Design | undefined
  export function simulate(
    p: import('./models').Sim & { architecture: string },
    n: number,
  ):
    | {
        signal: Float64Array<ArrayBuffer>
        clips: number
        residual: Float64Array<ArrayBuffer>
        state: Float64Array<ArrayBuffer>
        bin: number
      }
    | undefined
  export function closedLoop(
    a: number[],
    b: number[],
    bits: number,
    osr: number,
    level: number,
    n: number,
  ): { samples: Float64Array<ArrayBuffer>; clipped: number; peak: number } | undefined

  type Loop = Omit<import('./nsLoop').LoopConfig, 'loop'> & { architecture: string }
  type Transfer = {
    a: number
    ef_num: number[]
    ef_den: number[]
    numerator: number[]
    denominator: number[]
    ciOrder: number
    ciGain: number
    poles: number
  }
  export function ntfExperiment(
    design: import('./nsLoop').Design,
    bits: number,
    osr: number,
    level: number,
  ): Loop | undefined
  export function loopDefaults(): Loop
  export function loopBin(p: Loop): number
  export function loopTransfer(p: Loop): Transfer
  export function loopPower(numerator: number[], denominator: number[], f: number): number
  export function loopTheory(
    p: Loop,
    bits: number,
    enbw: number,
  ):
    | { t: Transfer; peak: number; expected: Float64Array<ArrayBuffer>; noise: number; sqnr: number }
    | undefined
  export function ktc(p: Loop, a: SarNetwork): number
  export function replay(p: Loop, a: SarNetwork, index: number, input: number): import('./sarCore').Step[]
  export function simulateLoop(
    p: Loop,
    a: SarNetwork,
  ): {
    samples: Float64Array<ArrayBuffer>
    bin: number
    fin: number
    input: Float64Array<ArrayBuffer>
    ef: Float64Array<ArrayBuffer>
    ci: Float64Array<ArrayBuffer>
    residue: Float64Array<ArrayBuffer>
    stored: Float64Array<ArrayBuffer>
    dac: Float64Array<ArrayBuffer>
    firstState: Float64Array<ArrayBuffer>
    secondState: Float64Array<ArrayBuffer>
    masks: Uint32Array<ArrayBuffer>
    flags: Uint8Array<ArrayBuffer>
    clips: number
    limited: number
    rail: number
    peak: number
    startup: number
    sigma: number
    rms: number
  }

  type PaperRecord = import('./survey').Paper
  type Family = import('./survey').Family
  type Point = import('./benchmark').DesignPoint
  export function classify(arch: string, title: string): Family[]
  export function matchesResearch(
    p: PaperRecord,
    filter: {
      types: Family[]
      all: boolean
      venue: string
      since: number
      fsLow: number
      fsHigh: number
      bwLow: number
      bwHigh: number
    },
  ): boolean
  export function proximity(
    fs: number,
    bw: number,
    rfs: number,
    rbw: number,
  ): { worst: number; other: number }
  export function neighbors(papers: PaperRecord[], fs: number, bw: number, factor: number): number[]
  export function distribution(values: number[], log: boolean): { count: number; median: number }
  export function changeDesign(
    points: Point[],
    current: number,
    action: string,
    index: number,
    items: Point[],
  ): { points: Point[]; reference: number } | undefined
  export function designIssue(
    name: string,
    fs: number,
    bw: number,
    sndr: number,
    power: number,
    known: boolean,
  ): string

  type DesignInfo = import('./benchmark').PointInfo
  type PeerRow = {
    title: string
    venue: string
    year: number
    id: string
    arch: string
    doi: string
    fs: number
    bw: number
    sndr: number
    power: number
    walden: number
    schreier: number
  }
  export function benchmarkRows(d: DesignInfo, rows: PeerRow[], factor: number): (string | number | null)[][]
  export function designTable(points: DesignInfo[], index: number): (string | number | null)[][]
  export function surveyTick(v: number): string
  type Observation = { x: number; y: number }
  type MapMark = { index: number; cx: number; cy: number }
  export function surveyPlot(
    data: Observation[],
    targets: Observation[],
    view: { width: number; height: number; log_y: boolean; zoom: boolean; factor: number; focus: number },
  ): {
    left: number
    right: number
    top: number
    bottom: number
    x: (v: number) => number
    y: (v: number) => number
    x_ticks: number[]
    y_ticks: number[]
    x_step: number
    samples: MapMark[]
    markers: MapMark[]
    labels: (Observation & MapMark)[]
    status: string[]
  }

  export function timeLabel(x: number, digits: number): string
  export function formatNumber(x: number, digits: number): string
  export function shortDecimal(x: number, digits: number): string
  export function formatCount(x: number): string
  export function formatHz(x: number, digits: number): string
  export function frameStats(
    rows: import('./dsp').FrameResult[],
    df: number,
  ): {
    freq: number
    level: number
    sndr: number
    incomplete: number
    worst: number | undefined
    warnings: string[]
  }
  export function fftIssue(
    d: {
      fs: number
      n: number
      osr: number
      nh: number
      frames: number
      radius: number
      start: number
      dcBins: number
      manual: boolean
      fin: number
    },
    length: number,
  ): string

  type Review = import('./dsp').Analysis
  type Finding = import('./diagnostics').Finding
  export function spectrumWarnings(a: Review, rateChanged: boolean, search: string, width: number): string[]
  export function reviewTiming(c: import('./capture').CaptureRecord, clock: string, rate: number): Finding[]
  export function reviewSpectrum(a: Review, n: number, window: string, bits: number): Finding[]

  export function recommendChannels(
    cols: {
      name: string
      kind: string
      n: number
      axis: number
      min: number
      max: number
      fs: number
      binary: boolean
      binary_width: number
      packed: number
    }[],
  ):
    | (Pick<
        import('./capture').CaptureSettings,
        | 'mode'
        | 'index'
        | 'minus'
        | 'bits'
        | 'mapping'
        | 'clock'
        | 'sampling'
        | 'time'
        | 'logic'
        | 'threshold'
      > & { buses: import('./capture').FileInfo['buses'] })
    | undefined
  export function indexedBits(time: boolean[], index: number, bits: number): number[]
  export function channelIds(
    mode: string,
    index: number,
    minus: number,
    msb: boolean,
    mapping: number[],
  ): number[]

  export function readMatrix(
    bytes: Uint8Array,
    inflate: (bytes: Uint8Array, start: number, length: number, budget: number) => Uint8Array,
  ): { name: string; v: Float64Array }[]
  export function mapKeys(): string[]

  export function exportTable(rows: unknown[][]): string
  export function worksheet(rows: unknown[][]): string
  export function csvChunks(header: string, n: number, line: (i: number) => string): string[]

  export function withWeights(bits: number, weights: number[]): SarConfig
  export function loopGains(): number[]
  export function loopLeaks(): number[]
  export function loopTypes(): import('./nsLoop').Architecture[]
  export function loopLabel(key: string): string
  export function omissionNames(): import('./nsLoop').Omission[]
  export function omissionLabel(k: string): string
  export function omissionsValid(keys: string[]): boolean
  export function nearestBin(x: number, n: number, osr: number): number
  export function alignmentIssue(
    fs: number,
    reference: number,
    length: number,
    start: number,
    n: number,
    times: Float64Array,
  ): string
  export function validRoots(d: import('./nsLoop').Design): boolean
  export function validLoop(p: Loop): boolean
  export function arrayConfig(p: Loop, c: SarConfig): SarConfig
  export function scanPoints(p: Loop, mode: string): { name: string; p: Loop }[]
  export function scanBaseline(p: Loop, mode: string): Loop | undefined
  export function measureLoop(
    p: Loop,
    c: SarConfig,
  ): {
    bin: number
    fin: number
    sndr: number
    enob: number
    sfdr: number
    peak: number
    clips: number
    limited: number
    rail: number
    error: string
  }

  export function corner(s: string): { process: string; vdd: number; temp: number; run: string }
  export function delayExample(): string
  export function pvtExamples(): { name: string; text: string }[]
  export function remap(
    channels: import('./capture').Channel[],
    names: string[],
    edge: boolean,
    clock: string,
    time: number,
    axis: string,
  ): { ids: number[]; time: number; clock: number }

  export function projectReader(
    header: Uint8Array,
    size: number,
  ):
    | {
        begin: number
        modern: boolean
        allows: (index: number) => boolean
        take: (kind: string, offset: number, size: number, sum: number, known: boolean) => number
        empty: () => boolean
        complete: () => boolean
      }
    | undefined
  export function projectChecksum(bytes: Uint8Array): number
  export function sameSamples(a: Float64Array, b: Float64Array): boolean
  export function validTrace(data: Float64Array, ordered: boolean): boolean

  export function cdacNetlist(
    a: NonNullable<ReturnType<typeof capArray>>,
    parasitic: number,
  ): { net: string; parts: { label: string; capacitance: number; node: string }[] }
  export function spectreSar(a: SarNetwork): string

  type Graphics = import('./figure').Drawing['items']
  export function drawSVG(items: Graphics, w: number, h: number, screen: boolean): string
  export function drawPDF(items: Graphics, w: number, h: number): string
  export function printPalette(): string[]
  export function screenInk(c: string): string

  type FigureStyle = import('./figure').Style
  export function printStyle(fs: number, osr: number): FigureStyle
  export function chartIssue(fs: number, df: number, style: FigureStyle): string
  export function spectrumFigure(
    traces: (import('./figure').Trace & { color: string })[],
    style: FigureStyle,
    screen: boolean,
  ): { width: number; height: number; items: Graphics }

  type Density = import('./density').Density
  export function densityRows(
    r: Density,
    o: import('./density').DensityOptions,
    tag: string,
  ): (string | number | undefined)[][]
  export function densityGraphic(
    records: Density[],
    view: string,
    dc: boolean,
    ideal: boolean,
    narrow: boolean,
  ):
    | {
        image: { width: number; height: number; items: Graphics }
        left: number
        right: number
        x0: number
        x1: number
        x: (i: number) => number
      }
    | undefined

  export function toneStatus(t: import('./dsp').Tone): string
  export function resolvedTone(t: import('./dsp').Tone): boolean
  export function harmonicTable(tones: import('./dsp').Tone[]): (string | number)[][]
  export function spurTable(spurs: import('./dsp').Analysis['spurs']): (string | number)[][]
  export function cadenceSample(kind: import('./cadence').Format): string

  export function batchTable(
    rows: ReturnType<typeof import('./measure').conditionRows>,
    limits: import('./measure').Limits,
    plan?: import('./dsp').Params & { frames: number },
  ): (string | number | undefined)[][]

  export function concise(n: number): string
  export function reading(n: number, axis: string): string
  export function difference(n: number, b: number, axis: string): string

  export function publicationDoi(
    venue: string,
    year: number,
    id: string,
    doi: string,
    authors: string,
    title: string,
  ): string
  export function publicationCatalog(
    source: { id: string; venue: string; year: number; doi: string; authors: string; title: string }[],
    docs: import('./literature').Citation[],
  ): {
    articles: { position: number; doc: import('./literature').Citation; points: number[]; text: string }[]
    linked: number
    years: number[]
    venues: string[]
  }
  export function linkPoints(survey: string[], papers: string[]): number[][]
  export function normalizedText(text: string): string
  export function searchIndex(text: string): string
  export function matcher(q: string): (text: string) => boolean

  type Bounds = import('./survey').Bounds
  export function surveyPresets(key: import('./survey').Dimension): Bounds[]
  export function surveyBounds(b: Bounds): { low: number; high: number; error: string; active: boolean }
  export function convertRange(b: Bounds, unit: number): Bounds
  export function compareSar(a: SarNetwork): number[]
  export function alignmentExample(rows: import('./sarSwitch').SwitchStep[]): string

  type FitSpectrum = NonNullable<ReturnType<typeof analyzeSpectrum>>
  export function evaluateCalibration(
    a: SarNetwork,
    training: Records,
    validation: Records,
    external: boolean,
  ): {
    coef: Coeff
    raw_rms: number
    rms: number
    training_count: number
    validation_name: string
    window: 'Rectangular' | 'Hann'
    raw: Float64Array
    corrected: Float64Array
    before: FitSpectrum
    after: FitSpectrum
    original: NonNullable<ReturnType<typeof transferSar>>
    fitted: NonNullable<ReturnType<typeof transferSar>>
  }

  export function rasterSize(
    width: number,
    height: number,
    dpi: number,
  ): { width: number; height: number } | undefined
  export function pngDensity(
    bytes: Uint8Array,
    dpi: number,
  ): { header: Uint8Array<ArrayBuffer>; parts: { start: number; end: number }[] } | undefined

  export function sampleTime(times: Float64Array, i: number, fs: number): number
  export function capturedRate(times: Float64Array, fs: number): number

  export function sessionLimit(): number

  export function projectWriter(): {
    demo: (identity: number, example: number) => void
    reserve: (
      identity: number,
      kind: 'file' | 'f64',
      size: number,
    ) => { kind: 'file' | 'f64' | 'ref' | 'demo1'; index: number; offset: number } | undefined
    payload: () => number
    header: (n: number) => Uint8Array<ArrayBuffer> | undefined
  }

  export function validMap(tools: Record<string, unknown>, families: string[], factors: number[]): boolean
  export function validProject(state: unknown, blocks: boolean, limit: number): boolean
}

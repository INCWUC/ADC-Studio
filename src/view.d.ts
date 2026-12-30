declare module '*/adc-view.mjs' {
  type Node = import('react').ReactElement
  type Guide = { intro: string; steps: { action: string; detail: string }[]; example: string; tip: string }
  type Chapter = { id: string; label: string; guide: Guide }
  export function manualBody(guide: Guide, chapters: Chapter[], view: string): Node

  export function projectKeys(template: boolean): string[]
  export function prepareTool<T>(key: string, init: () => T, change: (v: T) => T): void
  export function loadTools(snapshot: Record<string, unknown>): void
  export function savedTools(template?: boolean): Record<string, unknown>
  export function toolState<T>(
    key: string,
    initial: () => T,
  ): { value: T; set: import('react').Dispatch<import('react').SetStateAction<T>> }

  type Child = import('react').ReactNode
  export function iconButton(
    label: string,
    children: Child,
    action: () => void,
    cls: string,
    disabled: boolean,
  ): Node
  export function choice(
    items: { value: string; label: string }[],
    value: string,
    label: string,
    change: (value: string) => void,
    disabled: boolean,
  ): Node
  export function formField(label: string, tip: Child, child: Child): Node
  export function numericField(o: {
    label: string
    value: number
    unit: string
    change: (n: number) => void
    min: number
    max: number
    step: string
    immediate: boolean
    normalize?: (n: number) => number
  }): Node
  export function toggle(name: string, checked: boolean, change: (x: boolean) => void): Node
  export function rangeField(
    label: string,
    min: number,
    max: number,
    step: number,
    value: number,
    unit: string,
    change: (n: number) => void,
  ): Node
  export function segmented(
    items: { key: string; label: Child; selected: boolean }[],
    change: (index: number) => void,
    small: boolean,
  ): Node
  export function panel(
    title: string,
    icon: Child,
    action: Child,
    reset: (() => void) | undefined,
    children: Child,
    cls: string,
  ): Node
  export function stats(items: { label: string; value: string; unit: string }[]): Node

  export function tip(text: string, help: boolean): Node
  export function usage(
    topic: string,
    title: string,
    body: (label: string, view: string, close: () => void) => Child,
  ): Node
  export function dialog(
    title: string,
    icon: Child,
    manual: Child,
    close: () => void,
    children: Child,
    wide: boolean,
  ): Node
  export function popover(
    button: (open: boolean) => Child,
    children: (close: () => void) => Child,
    align: string,
    id: string,
  ): Node
  export function powerPage(): Node
  export function budgetPage(): Node

  export function measureElement<T extends Element>(): {
    node: import('react').RefObject<T | null>
    size: { width: number; height: number }
  }
  export function plotColors(): string[]
  export function extent(y: ArrayLike<number>): { low: number; high: number }
  export function plot(o: {
    lines: { y: ArrayLike<number>; label: string; color: string }[]
    xLabel: string
    yLabel: string
    x0: number
    x1: number
    min: number
    max: number
    bars: boolean
    points: boolean
    step: boolean
    log: boolean
    integerTicks: boolean
    unit: string
    digits: number
    selected: number
    onSelect?: (index: number) => void
  }): Node
  export function samplingPage(fs: number, n: number, input: number, notify: (s: string) => void): Node
  export function successivePage(): Node

  export function cdacPage(
    evaluate: (
      t: Float64Array,
      bits: number,
    ) => { sndr: number; sfdr: number; enob: number; source: import('./dsp').Source },
    publish: (s: import('./dsp').Source) => void,
  ): Node

  type Analysis = import('./dsp').Analysis
  export function framePanel(
    a: Analysis,
    fileName: string,
    disabled: boolean,
    prior: number,
    remember: (i: number) => void,
    inspect: (i: number) => void,
  ): Node
  export function frameCsv(a: Analysis, name: string): void

  type Density = import('./density').Density
  type DensityOptions = import('./density').DensityOptions
  type Curve = import('./density').Curve
  type RecordInfo = ReturnType<typeof import('./records').recordInfo>
  export function staticPage(p: {
    source: RecordInfo
    sources: RecordInfo[]
    linear: boolean
    opts: DensityOptions
    defaults: DensityOptions
    change: (o: DensityOptions) => void
    notify: (s: string) => void
    clear: () => void
    has_range: boolean
    start: number
    end: number
    measure: (index: number, o: DensityOptions, start: number, end: number, valid: boolean) => Density
    draw: (
      list: Density[],
      view: Curve,
      dc: boolean,
      ideal: boolean,
      narrow: boolean,
    ) => {
      x0: number
      x1: number
      left: number
      right: number
      width: number
      svg: string
      x: (i: number) => number
    }
    download: (
      kind: string,
      base: string,
      label: string,
      o: DensityOptions,
      list: Density[],
      view: Curve,
      ideal: boolean,
    ) => void
  }): Node

  type Focus = { title: string; bin: number }
  type Multi = import('./tones').ToneResult
  export function tonesPage(
    a: Analysis,
    name: string,
    defaults: import('./tones').TonePlan,
    example: () => void,
    draw: (r: Multi | undefined, band: boolean, focus: Focus | undefined) => Child,
  ): Node

  type FirPlan = import('./fir').FirPlan
  type Filtered = import('./fir').FirResult
  export function filterPage(io: {
    average: Analysis
    defaults: FirPlan
    initial: number
    times: Float64Array
    error: string
    clear: () => void
    select: (index: number) => Analysis
    run: (p: FirPlan, a: Analysis, frame: number, fin: number, done: (r: Filtered) => void) => () => void
    draw: (a: Analysis) => Child
    publish: (a: Analysis, wave: boolean) => void
    save: (a: Analysis) => void
  }): Node

  type Routes = typeof import('./nav').routes
  type Navigation = {
    tab: Routes[number]
    tools: boolean
    dialog: string
    show: (s: string) => void
    file?: File
    pass: (f?: File) => void
    notify: (s: string) => void
  }
  export function workspacePage(o: {
    nav: Navigation
    data: Source[]
    current: Source
    records: number
    example: boolean
    draft: boolean
    session: number
    pick: (s: Source) => void
    stage: (fs: File[]) => void
    content: Child
    overlays: Child
    usage: Child
    download: (kind: 'report' | 'stats' | 'fft' | 'data' | 'png' | 'paper') => void
  }): Node
  export function settingsBody(nav: Navigation): Node
  export function toolSearch(routes: typeof import('./nav').routes, go: (route: string) => void): Node

  type Source = import('./dsp').Source
  type Params = import('./dsp').Params
  type ActiveRecord = {
    data: Source[]
    records: Source[]
    src: Source
    config: Params
    draft?: Params
    dirty: number
    edit: (p?: Params) => void
    apply: (p: Params) => void
  }
  export function useStudio(host: {
    demos: Source[]
    routes: Routes
    defaults: DensityOptions
    version: string
    analyze: (s: Source, p: Params) => Analysis
    renamed: (s: Source, alias: string) => Source
  }): {
    nav: Navigation
    book: ActiveRecord
    a: Analysis
    options: DensityOptions
    setOptions: (o: DensityOptions) => void
    revision: number
    session: number
    region?: [number, number]
    clear: () => void
    compare?: Source
    setCompare: (s?: Source) => void
    incoming?: Source
    selected: number[]
    selectPapers: (indices: number[]) => void
    traces: Trace[]
    batch: boolean
    pendingFiles?: File[]
    stage: (files: File[]) => void
    consumed: () => void
    publish: (traces: Trace[]) => void
    pick: (s: Source) => void
    switch_record: (s: Source) => void
    add: (s: Source, destination?: string) => void
    rename: (s: Source, alias: string) => void
    remove: (s?: Source) => void
    snapshot: (template: boolean, compact: boolean) => ProjectFile
    restore: (s: ProjectFile) => void
    open_data: (again: boolean) => void
    imported: (s: Source) => void
    apply_range: (start: number, end: number, page: string) => void
    close: () => void
  }
  type Capture = import('./capture').CaptureRecord
  export function metricCards(
    a: Analysis,
    labels: { id: string; label: string; unit: string; help: string }[],
  ): Node
  export function takeFields(
    c: Capture,
    bits: number,
    mode: string,
    how: string,
    rate: number,
    start: number,
    end: number,
  ): [string, string][]
  export function captureStrip(
    c: Capture,
    format: string,
    sampling: string,
    hasFile: boolean,
    reimport: () => void,
    describe: () => [string, string][],
  ): Node
  export function fftDetails(p: {
    a: Analysis
    file: string
    focus: (bin: number, title: string) => void
    warnings: string[]
    findings: import('./diagnostics').Finding[]
    search: string
    window: string
  }): Node

  type OptionItem = { value: string; label: string }
  export function analyzer(io: {
    a: Analysis
    form: Required<Params>
    dirty: boolean
    message: string
    length: number
    source_osr: number
    back: { index: number; n: number; start: number; frames: number }
    warn: string
    capture: Child
    metrics: Child
    shortcut: Child
    detail: (focus: (bin: number, title: string) => void) => Child
    frames: (inspect: (index: number) => void) => Child
    spectrum: (
      focus: Focus | undefined,
      depth: number,
      markers: boolean,
      floor: boolean,
      band: boolean,
    ) => Child
    compare: number
    compared: boolean
    candidates: () => OptionItem[]
    choose: (index: number) => void
    windows: OptionItem[]
    searches: OptionItem[]
    inspect: (index: number) => void
    average: () => void
    activate: (frames: number) => void
    patch: (change: Partial<Params>) => void
    analyze: () => void
    reset: () => void
    discard: () => void
    seven: () => void
    notify: (msg: string) => void
  }): Node

  export function interactiveSpectrum(input: {
    a: Analysis
    id: string
    markers: boolean
    floor: boolean
    band: boolean
    depth: number
    multi?: Multi
    focus?: Focus
    overlay: Float64Array
    comparison: string
    overlay_peak: number
    theory: boolean
    download: () => void
  }): Node

  type Settings = import('./capture').CaptureSettings
  type FileInfo = import('./capture').FileInfo
  export function captureFields(io: {
    columns: (import('./capture').Channel & { fs: number; kind: string })[]
    buses: FileInfo['buses']
    settings: Settings & { startSec: number; endSec: number }
    modes: OptionItem[]
    sampling: OptionItem[]
    windows: OptionItem[]
    time_units: OptionItem[]
    change: (s: Partial<Settings>) => void
    reset: () => void
  }): Node
  export function capturePreview(
    view: import('./capture').InspectResult,
    clock: string,
    description: string,
    deviation: number,
    seek: (n: number) => void,
    locked: boolean,
  ): Node
  type OpenFile = { file: File; fmt: import('./cadence').Format; example: boolean; settings?: Settings }
  export type ReaderEvents = {
    ready: (info: FileInfo) => void
    progress: (n: number) => void
    preview: (id: number, v: import('./capture').InspectResult) => void
    fail: (id: number, s: string) => void
    result: (id: number, source: Source) => void
  }
  export type LocalReader = {
    close: () => void
    preview: (id: number, s: Settings, start: number) => void
    seek: (id: number, start: number) => void
    accept: (id: number) => void
  }
  export function importDialog(io: {
    initial?: OpenFile
    format: import('./cadence').Format
    formats: OptionItem[]
    examples: typeof import('./cadenceExamples').examples
    sample: (fmt: import('./cadence').Format) => string
    folder: Child
    title: (fmt: import('./cadence').Format) => string
    close: () => void
    start: (source: OpenFile, events: ReaderEvents) => LocalReader
    add: (record: Source, f: OpenFile) => void
    fields: (info: FileInfo, s: Settings, patch: (p: Partial<Settings>) => void, reset: () => void) => Child
    preview: (v: import('./capture').InspectResult, seek: (start: number) => void, locked: boolean) => Child
  }): Node

  type DelayRow = Required<import('./measure').DelayRow>
  export function delayPage(
    io: {
      file_name: string
      name: string
      example: boolean
      description: string
      digital: boolean
      edge: boolean
      count: number
      period: number
      frames: number
      plan: Params
      busy: boolean
      error: string
      cancel: () => void
      run: (
        n: number,
        o: import('./measure').DelayOptions,
        progress: (count: number) => void,
        done: (result: { rows: DelayRow[]; window?: import('./measure').Plateau }) => void,
      ) => void
      apply: (n: number, phase: number) => void
    },
    available: boolean,
    hasFile: boolean,
    demo: boolean,
    toggleDemo: () => void,
    open: (again: boolean) => void,
  ): Node

  type Batch = import('./pvt').Batch
  type BatchRow = import('./measure').BatchRow
  type Plan = import('./measure').Plan
  type Trace = import('./figure').Trace
  export function conditionOverlay(p: {
    batch: Batch
    selected: number[]
    publish: (lines: Trace[]) => void
    read: (
      file: File,
      plan: Plan,
      label: string,
      done: (t: Trace) => void,
      warn: (s: string) => void,
    ) => () => void
    draw: (lines: Trace[]) => string
    colors: string[]
  }): Node
  export function pvtPage(p: {
    a: Analysis
    active: string
    has_template: boolean
    defaults: Params
    windows: OptionItem[]
    pending?: File[]
    consumed: () => void
    example: () => File[]
    normalize: typeof import('./measure').conditionRows
    start: (
      files: File[],
      params: Params,
      automatic: boolean,
      template: boolean,
      append: (row: BatchRow, plan?: Plan) => void,
      done: () => void,
    ) => void
    stop: () => void
    stop_single: () => void
    busy: boolean
    reading: boolean
    error: string
    read: (file: File, plan: Plan, example: boolean) => void
    open: () => void
    download: (batch: Batch, limits: import('./measure').Limits, excel: boolean) => void
    overlay: (batch: Batch, selected: number[]) => Child
    to_map: (batch: Batch, indices: number[]) => void
    benchmark: Child
  }): Node

  type Point = import('./benchmark').PointInfo
  type Comparison = { points: Point[]; reference: number; colors: string[]; select: (i: number) => void }
  export function pointStrip(c: Comparison, axis: string, status: string[]): Node
  export function designCompare(c: Comparison, edit: (i: number) => void, download: () => void): Node
  export function pvtDesigns(
    points: Point[],
    existing: number,
    send: (rows: Point[], base: number, replace: boolean) => void,
    close: () => void,
  ): Node

  export function benchmarkShortcut(dirty: boolean, dialog: (close: () => void) => Child): Node
  export function designEditor(p: {
    spectrum: Point
    current?: Point
    replacing: string
    append: boolean
    close: () => void
    remove: () => void
    save: (d: Point, append: boolean) => void
  }): Node
  export function designSummary(p: {
    point: Point
    axis: string
    reference: number
    count: number
    median: number
    label: string
    view: string
    factor: number
    factors: number[]
    edit: () => void
    update: (view: import('./benchmark').Benchmark['view'], factor: number) => void
  }): Node

  type Bounds = import('./survey').Bounds
  type Family = import('./survey').Family
  type Paper = import('./survey').Paper
  type Axis = import('./benchmark').Axis
  type Dimension = import('./survey').Dimension
  type Scale = ReturnType<typeof import('./mapPlot').viewAxes>
  type Scope = ReturnType<typeof import('./survey').interval>
  export function mapPicture(io: {
    axis: Axis
    caption: string
    xAxis: Dimension
    list: Paper[]
    active: Family[]
    points: Point[]
    reference: number
    colors: string[]
    factor: number
    nearby: boolean
    band: { low: number; high: number; active: boolean }
    filtered: boolean
    plot: (w: number, h: number) => Scale
  }): { code: string; width: number; height: number }
  export function surveyMap(io: {
    list: Paper[]
    active: Family[]
    show: (p: Paper) => void
    total: number
    speed: Scope
    bandwidth: Scope
    points: Point[]
    reference: number
    focus: unknown
    factor: number
    peers: number
    axes: OptionItem[]
    colors: string[]
    families: { name: string; description: string; ink: string }[]
    token: unknown
    style: (axis: Axis, x: Dimension, width: number, height: number) => Scale
    export_file: (
      kind: 'design' | 'peers' | 'png' | 'svg',
      axis: Axis,
      xAxis: Dimension,
      filtered: boolean,
    ) => void
    edit: () => void
    add: () => void
    select: (i: number) => void
    strip: (axis: Axis, status: string[]) => Child
    summary: (axis: Axis) => Child
  }): Node

  type SarConfig = import('./sarCore').SarConfig
  type Network = import('./sarCore').Network
  export function sarLab(io: {
    id: string
    initial: SarConfig
    build: (c: SarConfig) => Network
    classic: Child
    page: (network: Network, patch: (p: Partial<SarConfig>) => void) => Child
    editor: (c: SarConfig, save: (d: SarConfig) => void, close: () => void) => Child
    simulate: () => void
  }): Node
  export function sarSettings(io: {
    c: SarConfig
    defaults: () => SarConfig
    commit: (c: SarConfig) => void
    close: () => void
    save: (c: SarConfig) => void
    load: (f: File, apply: (c: SarConfig) => void, warn: (s: string) => void) => void
  }): Node
  export function sarArray(a: Network, patch: (p: Partial<SarConfig>) => void, download: () => void): Node

  type SarPatch = (p: Partial<SarConfig>) => void
  export function sarConversion(a: Network, patch: SarPatch, send: () => void): Node
  export function sarRedundancy(a: Network, patch: SarPatch, compare: (a: Network) => number[]): Node
  export function yieldPage(
    a: Network,
    patch: SarPatch,
    xlsx: (sheet: string) => void,
    inspect: (seed: number) => void,
  ): Node

  type SwitchStep = import('./sarSwitch').SwitchStep
  export function switchPage(io: {
    a: Network
    patch: SarPatch
    labels: OptionItem[]
    actions: OptionItem[]
    alignment: (rows: SwitchStep[]) => Child
  }): Node
  export function alignment(
    rows: SwitchStep[],
    cols: OptionItem[],
    loaded: boolean,
    picker: (change: () => void) => Child,
    read: (options: import('./sarSwitch').AlignOptions) => {
      error: string
      measured: { time: number; vp: number; vn: number; decision: number }[]
    },
  ): Node

  type Coef = import('./sarCore').Coeff
  export function calibrationPage(io: {
    a: Network
    patch: SarPatch
    output?: ReturnType<typeof import('./sarFit').evaluateCalibration>
    problem: string
    using_files: boolean
    training: boolean
    validation: boolean
    training_input: Child
    validation_input: Child
    example: (test: boolean) => void
    publish: (corrected: boolean) => void
    verify: () => void
    save: (v: Coef) => void
    load: (f: File, apply: (v: Coef) => void, warn: (s: string) => void) => void
  }): Node

  type Dataset = import('./cadence').Dataset
  export function waveFile(
    file: File | undefined,
    update: (file?: File) => void,
    read: (file: File, done: (d: Dataset) => void, failed: (text: string) => void) => void,
  ): { data: Dataset | undefined; picker: (title: string, changed?: () => void) => Node }

  export function ntfDesigner(io: {
    measure: (samples: Float64Array, bits: number, osr: number, order: number) => Analysis
    add: (a: Analysis) => void
    download: (a: Analysis) => void
    send: (r: import('./nsLoop').Design, bits: number, osr: number, stim: number) => void
    notify: (s: string) => void
  }): Node

  type NativeLoop = ReturnType<typeof import('../_build/adc-kernel.mjs').loopDefaults>
  type ScanDriver = {
    p: NativeLoop
    sar: SarConfig
    apply: (p: NativeLoop) => void
    run: (
      p: NativeLoop,
      mode: import('./nsLoop').ScanMode,
      next: (row: {
        trial: ReturnType<typeof import('../_build/adc-kernel.mjs').measureLoop> | undefined
        error: string
      }) => void,
      finish: (error: string) => void,
    ) => () => void
  }
  export function loopGrid(
    driver: ScanDriver,
    change: (p: NativeLoop) => void,
    publish: (p: NativeLoop) => void,
  ): Node
  type RunData = Omit<import('./nsLoop').LoopRun, 'source'> & { samples: Float64Array }
  type Experiment = import('./nsLoop').Experiment
  export function loopLab(io: {
    driver: ScanDriver
    noise: boolean
    current: Analysis
    available: number
    name: string
    launch: (
      compare: import('./nsLoop').Baseline,
      done: (v: { original: Experiment; run: RunData }) => void,
      fail: (s: string) => void,
    ) => () => void
    analyze: (r: Experiment) => { data: Analysis; other?: Analysis; name: string; reason: string }
    save_config: (p: NativeLoop) => import('./nsLoop').LoopConfig
    load: (
      file: File,
      done: (v: { config: NativeLoop; sar?: SarConfig }) => void,
      fail: (e: string) => void,
    ) => void
    array: (sar: SarConfig) => void
    modal: (close: () => void, child: Child) => Child
    add: (a: Analysis, id: string) => void
    download: (a: Analysis) => void
    notify: (text: string) => void
  }): Node

  type ScopeSignal = {
    id: number
    name: string
    unit: string
    bus: boolean
    lane: Required<import('./scope').Lane>
  }
  export function timeScope(io: {
    source: import('./dsp').Source
    output: ScopeSignal
    fs: number
    start: number
    bits: number
    edge: boolean
    signal: string
    sampling: string
    name: string
    has_file: boolean
    read: (done: (traces: ScopeSignal[]) => void, fail: (message: string) => void) => () => void
    demo: () => void
    valid: (start: number, n: number) => string
    apply: (start: number, end: number, page: string) => void
  }): Node

  export function fomPage(a: Analysis): Node

  type Benchmark = import('./benchmark').Benchmark
  type UpdateBench = (bench: Benchmark) => void
  export function researchPage(io: {
    id: string
    points: { venue: string; title: string; authors: string; id: string; doi: string; year: number }[]
    catalog: typeof import('./literature').catalog
    papers: Paper[]
    families: { name: Family; description: string; ink: string }[]
    selected: number[]
    choose: (ids: number[]) => void
    notify: (s: string) => void
    empty: Benchmark
    describe: (b: Benchmark) => {
      design?: Point
      factor: number
      nearby: boolean
      group: boolean
      index: number
      count: number
    }
    reset: (b: Benchmark) => Benchmark
    map_view: (props: {
      bench: Benchmark
      list: Paper[]
      peers: Paper[]
      active: Family[]
      ranges: Record<Dimension, Bounds>
      show: (p: Paper) => void
      update: UpdateBench
      edit: () => void
      add: () => void
    }) => Child
    compare: (b: Benchmark, update: UpdateBench, edit: (i: number) => void) => Child
    editor: (b: Benchmark, i: number, update: UpdateBench, close: () => void) => Child
    modal: (title: string, usage: 'measurement' | 'citation', close: () => void, children: Child) => Child
  }): Node

  export function paperPage(io: {
    a: Analysis
    source: Source
    sources: Source[]
    group: Trace[]
    initialBatch: boolean
    token: (s: Source) => symbol
    initial: symbol[]
    rate: (s: Source) => number
    valid: (s: Source) => boolean
    trace: (s: Source, label: string) => Trace
    download: (
      source: string,
      ext: 'pdf' | 'svg' | 'png',
      content: string,
      width: number,
      height: number,
      dpi: number,
    ) => void
  }): Node

  type ExportData = {
    a: Analysis
    name: string
    base: string
    alias_name: string
    capture?: Capture
    signal: string
    sampling: string
    times: Float64Array
    captured_rate: number
    encoding: { bits: number; mode: string; twos: boolean; normalizedBy: number; offset: number }
    version: string
    notes: string[]
    diagnostics: import('./diagnostics').Finding[]
    metrics: Parameters<typeof metricCards>[1]
    python: string
    matlab: string
    verilog: string
    css: string
    synthetic: boolean
    source_format: string
    search_name: string
    window_name: string
    fields: () => [string, string][]
  }
  export function analysisReport(io: ExportData): string
  export function exportResult(io: ExportData, kind: import('./exports').Kind): void
  export function exportPage(
    io: ExportData,
    plot: (kind: 'paper' | 'svg' | 'png') => void,
    notify: (text: string) => void,
  ): Node

  export function recordManager(io: {
    records: Source[]
    active: Source
    pending?: Source
    close: () => void
    pick: (s: Source) => void
    remove: (s?: Source) => void
    rename: (s: Source, alias: string) => void
    backup: () => string
  }): Node

  type ProjectFile = import('./project').Snapshot
  type ProjectPreview = { snapshot: ProjectFile; template: boolean; compact: boolean; label: string }
  type ProjectSize = { size: number; issue: string }
  export function projectDialog(io: {
    source: Source
    origin: unknown
    base: string
    fs: number
    n: number
    dirty: number
    captured: boolean
    file?: File
    manage: () => void
    notify: (text: string) => void
    restore: (s: ProjectFile) => void
    prepare: (compact: boolean) => ProjectSize & {
      save: (template: boolean, name: string) => ProjectSize
      sources: number
      raw: boolean
      benchmark: boolean
      batch: boolean
      laboratory: boolean
    }
    open: (file: File, done: (v: ProjectPreview) => void, failed: (text: string) => void) => void
    replace: (file: File, pending: ProjectPreview | undefined, failed: (text: string) => void) => () => void
  }): Node

  export function helpGuide(
    sections: { title: string; paragraphs: string[] }[],
    version: string,
    licenses: string,
  ): Node
}

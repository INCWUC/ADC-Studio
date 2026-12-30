///|
pub(all) struct ExportData {
  a : Measurement
  base : String
  name : String
  alias_name : String
  capture : @r.Opaque
  signal : String
  sampling : String
  encoding : @report.SampleEncoding
  times : FixedArray[Double]
  captured_rate : Double
  version : String
  notes : FixedArray[String]
  diagnostics : FixedArray[Finding]
  metrics : FixedArray[MetricLabel]
  python : String
  matlab : String
  verilog : String
  css : String
  synthetic : Bool
  source_format : String
  search_name : String
  window_name : String
  fields : () -> FixedArray[FixedArray[String]]
}

///|
fn export_stats(io : ExportData) -> Unit {
  let a = io.a
  let p = a.p
  let rows : Array[FixedArray[@report.Cell]] = [
    [Text("metric"), Text("value"), Text("unit")],
  ]
  fn number(name : String, x : Double, unit : String) -> Unit {
    rows.push([
      Text(name),
      if x.is_finite() {
        Numeric(x)
      } else {
        Text("NA")
      },
      Text(unit),
    ])
  }
  fn field(name : String, value : String) -> Unit {
    rows.push([Text(name), Text(value), Empty])
  }
  for label in io.metrics {
    number(label.label, metric_value(a, label.id), label.unit)
  }
  number("Sample rate", p.fs, "Hz")
  number("Captured rate", io.captured_rate, "Hz")
  let status = if a.reason != "" {
    a.reason
  } else if !a.sndr.is_finite() {
    "SNDR 不可用"
  } else if a.stability.warnings.length() > 0 || a.clip > 0 {
    "需复核"
  } else {
    "OK"
  }
  field("Status", status)
  field("Notes", io.notes[:].join(" / "))
  field("Version", io.version)
  field("Alias", io.alias_name)
  number("Frequency", a.signalHz, "Hz")
  number("N", p.n.to_double(), "")
  number("OSR", p.osr, "")
  number("Frames", a.frames.to_double(), "")
  number("Bandwidth", p.fs / (2.0 * p.osr), "Hz")
  field("Search", a.search)
  number("DC guard", a.dcBins.to_double(), "bins")
  number("Integration radius", a.radius.to_double(), "bins")
  number("Noise", a.noiseDb, "dBFS")
  number("Density", a.density, "dBFS/Hz")
  number("First timestamp", @report.sample_time(io.times, p.start, p.fs), "s")
  number(
    "Last timestamp",
    @report.sample_time(io.times, p.start + a.x.length() - 1, p.fs),
    "s",
  )
  field("Signal", io.signal)
  field("Method", io.sampling)
  field("Window", p.win)
  number("Noise slope", a.slope, "dB/dec")
  number("Max harmonic", p.nh.to_double(), "")
  number("Start", p.start.to_double(), "samples")
  field("Source", io.name)
  csv_file(io.base + "_metrics.csv", FixedArray::from_array(rows[:]))
}

///|
fn export_settings(io : ExportData) -> Unit {
  let a = io.a
  let data = attrs().set("version", io.version).set("source", io.name)
  if io.alias_name != "" {
    ignore(data.set("alias", io.alias_name))
  }
  ignore(
    data
    .set("capture", io.capture)
    .set("params", a.p)
    .set("capturedRateHz", io.captured_rate)
    .set("frames", a.frames),
  )
  if a.segments.length() > 0 {
    ignore(data.set("segments", a.segments).set("stability", a.stability))
  }
  ignore(
    data
    .set("signalHz", a.signalHz)
    .set("windowCoefficients", @dsp.window_coefficients(a.p.win))
    .set("notes", io.notes)
    .set("diagnostics", io.diagnostics),
  )
  @r.save_text(
    io.base + "_settings.json",
    pretty_json(data),
    "application/json",
  )
}

///|
fn export_script(io : ExportData, kind : String) -> Unit {
  let a = io.a
  let p = a.p
  let mime = "text/plain;charset=utf-8"
  if kind == "verilog" {
    if a.reason != "" || a.tones.length() == 0 {
      return
    }
    let fundamental = a.tones[0]
    let script = io.verilog
      .replace_all(
        old="ADC_STUDIO_FREQ",
        new=@format.scientific(fundamental.freq, 12),
      )
      .replace_all(
        old="ADC_STUDIO_AMPLITUDE",
        new=@format.scientific(@dsp.amplitude(fundamental.db), 12),
      )
    @r.save_text("adc_stimulus.va", script, mime)
    return
  }
  let w = @dsp.window_coefficients(p.win)
  let coeffs = FixedArray::makei(w.length(), fn(i) { decimal(w[i]) })
  let file = if kind == "python" { "plot_adc.py" } else { "plot_adc.m" }
  let template = if kind == "python" { io.python } else { io.matlab }
  let script = template
    .replace_all(old="ADC_STUDIO_LENGTH", new=p.n.to_string())
    .replace_all(old="ADC_STUDIO_RATE", new=decimal(p.fs))
    .replace_all(old="ADC_STUDIO_OSR", new=decimal(p.osr))
    .replace_all(old="ADC_STUDIO_FRAMES", new=a.frames.to_string())
    .replace_all(old="ADC_STUDIO_WINDOW", new="[" + coeffs[:].join(",") + "]")
  @r.save_text(file, script, mime)
}

///|
#export_name("exportResult")
pub fn export_result(io : ExportData, kind : String) -> Unit {
  let a = io.a
  let mime = "text/csv;charset=utf-8"
  match kind {
    "data" => {
      let parts = @report.samples_csv(
        a.x,
        a.p.start,
        io.times,
        a.p.fs,
        io.encoding,
        decimal,
      )
      @r.save_parts(io.base + "_samples.csv", parts, mime)
    }
    "fft" =>
      @r.save_parts(
        io.base + "_spectrum.csv",
        @report.spectrum_csv(a.spectrum, a.power, a.df, decimal),
        mime,
      )
    "stats" => export_stats(io)
    "tones" => csv_file(io.base + "_harmonics.csv", @report.tone_rows(a.tones))
    "params" => export_settings(io)
    "frames" =>
      frame_csv(
        { segments: a.segments, stability: a.stability, p: { n: a.p.n, }, },
        io.base,
      )
    "report" =>
      @r.save_text(
        io.base + "_report.html",
        analysis_report(io),
        "text/html;charset=utf-8",
      )
    "python" | "matlab" | "verilog" => export_script(io, kind)
    _ => ()
  }
}

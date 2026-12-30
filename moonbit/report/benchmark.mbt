///|
pub(all) struct SurveyPeer {
  title : String
  venue : String
  year : Int32
  id : String
  arch : String
  doi : String
  fs : Double
  bw : Double
  sndr : Double
  power : Double
  walden : Double
  schreier : Double
}

///|
fn measured(v : Double) -> Cell {
  if v.is_finite() {
    Numeric(v)
  } else {
    Empty
  }
}

///|
fn ratio(v : Double, base : Double) -> Cell {
  if base > 0.0 && base.is_finite() {
    measured(v / base)
  } else {
    Empty
  }
}

///|
/// Relative efficiency is a ratio for linear metrics and a difference
/// for dB metrics. Missing power must not be filled from the reference.
pub fn design_rows(
  points : FixedArray[@bench.DesignPoint],
  reference : Int32,
) -> FixedArray[FixedArray[Cell]] {
  if reference < 0 || reference >= points.length() {
    return []
  }
  let base = points[reference]
  FixedArray::makei(points.length() + 1, fn(k) {
    if k == 0 {
      return [
        Text("Slot"),
        Text("Name"),
        Text("Reference"),
        Text("Source"),
        Text("Review"),
        Text("fs_Sps"),
        Text("BW_Hz"),
        Text("OSR"),
        Text("fin_Hz"),
        Text("SNDR_dB"),
        Text("Power_W"),
        Text("Walden_fJ_per_step"),
        Text("Schreier_dB"),
        Text("SNDR_minus_reference_dB"),
        Text("Power_over_reference"),
        Text("Walden_over_reference"),
        Text("Schreier_minus_reference_dB"),
      ]
    }
    let i = k - 1
    let p = points[i]
    let energy = p.reading("walden")
    let score = p.reading("schreier")
    [
      Text(@bench.design_letter(i)),
      Text(p.name),
      Numeric(if i == reference { 1.0 } else { 0.0 }),
      Text(@bench.design_name(p.source)),
      Numeric(if p.review == 1 { 1.0 } else { 0.0 }),
      Numeric(p.fs),
      Numeric(p.bw),
      Numeric(p.fs / (2.0 * p.bw)),
      measured(p.fin),
      Numeric(p.sndr),
      measured(p.reading("power")),
      measured(energy),
      measured(score),
      Numeric(p.sndr - base.sndr),
      ratio(p.reading("power"), base.reading("power")),
      ratio(energy, base.reading("walden")),
      measured(score - base.reading("schreier")),
    ]
  })
}

///|
pub fn benchmark_rows(
  d : @bench.DesignPoint,
  peers : FixedArray[SurveyPeer],
  factor : Double,
) -> FixedArray[FixedArray[Cell]] {
  let power = d.reading("power")
  let energy = d.reading("walden")
  let score = d.reading("schreier")
  FixedArray::makei(peers.length() + 2, fn(i) {
    if i == 0 {
      return [
        Text("Source"),
        Text("Name"),
        Text("Venue"),
        Text("Year"),
        Text("ID"),
        Text("Architecture"),
        Text("DOI"),
        Text("fs_Sps"),
        Text("BW_Hz"),
        Text("fin_Hz"),
        Text("SNDR_dB"),
        Text("Power_W"),
        Text("Walden_fJ_per_step"),
        Text("Schreier_dB"),
        Text("Max_factor"),
        Text("Distance_factor"),
        Text("Design_minus_survey_SNDR_dB"),
        Text("Design_over_survey_power"),
        Text("Design_over_survey_Walden"),
        Text("Design_minus_survey_Schreier_dB"),
      ]
    }
    if i == 1 {
      return [
        Text(@bench.design_name(d.source)),
        Text(d.name),
        Empty,
        Empty,
        Empty,
        Empty,
        Empty,
        Numeric(d.fs),
        Numeric(d.bw),
        measured(d.fin),
        Numeric(d.sndr),
        measured(power),
        measured(energy),
        measured(score),
        Numeric(factor),
        Numeric(1),
        Empty,
        Empty,
        Empty,
        Empty,
      ]
    }
    let p = peers[i - 2]
    let distance = @bench.proximity(p.fs, p.bw, d.fs, d.bw)
    [
      Text("B. Murmann ADC Performance Survey 1997-2026 (2026-08-01), HF"),
      Text(p.title),
      Text(p.venue),
      Numeric(p.year.to_double()),
      Text(p.id),
      Text(p.arch),
      Text(p.doi),
      Numeric(p.fs),
      Numeric(p.bw),
      Empty,
      measured(p.sndr),
      measured(p.power),
      measured(p.walden),
      measured(p.schreier),
      Numeric(factor),
      Numeric(distance.worst),
      measured(d.sndr - p.sndr),
      ratio(power, p.power),
      ratio(energy, p.walden),
      measured(score - p.schreier),
    ]
  })
}

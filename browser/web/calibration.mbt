///|
#export_name("sarRecords")
pub fn records(a : @sar.Network, n : Int32, sine : Bool) -> @sar.Records? {
  @sar.records(a, n, sine)
}

///|
extern "js" fn invalid_records(message : String) -> @sar.Records =
  #| (message) => { throw new Error(message) }

///|
#export_name("readDecisions")
pub fn read_decisions(
  a : @sar.Network,
  data : InputData,
  reference : Bool,
) -> @sar.Records {
  let columns = FixedArray::makei(data.cols.length(), fn(i) {
    data.cols[i].column()
  })
  match a.decisions(columns, training=reference, name=data.name) {
    Ok(r) => r
    Err(e) => invalid_records(e)
  }
}

///|
#export_name("validCoefficients")
pub fn valid_coefficients(c : @sar.Coefficients, n : Int32) -> Bool {
  valid_weight_fields(fields_of(c), n)
}

///|
#export_name("sarIssue")
pub fn sar_issue(c : @sar.Config) -> String {
  sar_problem(fields_of(c))
}

///|
#export_name("trainingRows")
pub fn training_rows(
  a : @sar.Network,
  r : @sar.Records,
) -> FixedArray[FixedArray[TableValue]] {
  let levels = (1 << a.c.bits).to_double()
  FixedArray::makei(r.x.length() + 1, fn(row) {
    FixedArray::makei(a.n + 1, fn(col) {
      if row == 0 {
        return table_label(if col == 0 { "VIN" } else { "D" + col.to_string() })
      }
      if col == 0 {
        return table_reading(r.x[row - 1] * a.c.vref / levels)
      }
      table_reading(((r.masks[row - 1] >> (col - 1)) & 1).to_double())
    })
  })
}

///|
#export_name("calibrate")
pub fn fit(
  a : @sar.Network,
  r : @sar.Records,
  only_ls : Bool,
) -> @sar.Coefficients? {
  if only_ls {
    @sar.solve(a, r)
  } else {
    @sar.calibrate(a, r)
  }
}

///|
pub(all) struct FitComparison {
  before : Review
  after : Review
}

///|
/// Reconstruct the two spectra for an already fitted coefficient set.
/// Neither path estimates weights from the validation input.
#export_name("evaluateFit")
pub fn evaluate_fit(
  a : @sar.Network,
  r : @sar.Records,
  c : @sar.Coefficients,
  external_file : Bool,
) -> FitComparison {
  if !valid_weight_fields(fields_of(c), a.n) {
    invalid_input("拟合系数无效，请检查激励和位顺序。")
  }
  fn measure(coef : @sar.Coefficients, corrected : Bool) -> Review {
    let source = reconstructed_source(
      a,
      r.name,
      @sar.reconstruct_samples(a, r, coef),
      if external_file {
        "Hann"
      } else {
        "Rectangular"
      },
      corrected,
    )
    analyze_record(generated_record(source), incoming_parameters(source.params))
  }
  {
    before: measure({ weights: a.c.weights, bias: 0.0, }, false),
    after: measure(c, true),
  }
}

///|
fn generated_record(source : GeneratedSource) -> SourceData = "%identity"

///|
#export_name("errorRms")
pub fn rms(r : @sar.Records, c : @sar.Coefficients) -> Double {
  @sar.rms(r, c)
}

///|
fn reconstructed_source(
  a : @sar.Network,
  name : String,
  samples : FixedArray[Double],
  window : String,
  corrected : Bool,
) -> GeneratedSource {
  {
    name: if corrected {
      "SAR_calibrated.csv"
    } else {
      "SAR_raw.csv"
    },
    samples,
    bits: Some(a.c.bits),
    params: synthesized_grid(samples, a.c.fs * 1.0e6, 1.0, window),
    note: name + " · 数字位权重构",
  }
}

///|
#export_name("calibratedSource")
pub fn calibrated_source(
  a : @sar.Network,
  r : @sar.Evaluation,
  corrected : Bool,
) -> GeneratedSource {
  reconstructed_source(
    a,
    r.validation_name,
    if corrected {
      r.corrected
    } else {
      r.raw
    },
    r.window,
    corrected,
  )
}

///|
#export_name("calibrationFile")
pub fn calibration_file(a : @sar.Network, input : Field) -> @sar.Coefficients? {
  if input.get("schema").string() != "adc-sar-fit-1" ||
    input.get("bits").number() != a.c.bits.to_double() ||
    input.get("order").string() != "D1-first" ||
    !valid_weight_fields(input, a.n) {
    return None
  }
  guard input.get("nominal").array() is Some(weights) else { return None }
  if weights.length() != a.n {
    return None
  }
  for i in 0..<a.n {
    if weights[i].number() != a.c.weights[i] {
      return None
    }
  }
  let c = coeff_model(input)
  Some({ weights: c.weights, bias: c.bias, })
}

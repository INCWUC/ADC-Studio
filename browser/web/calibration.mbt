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
  fn measure(coef : @sar.Coefficients, suffix : String) -> Review {
    let source : GeneratedSource = {
      name: "SAR_" + suffix + ".csv",
      samples: @sar.reconstruct_samples(a, r, coef),
      bits: Some(a.c.bits),
      params: {
        n: r.x.length(),
        fs: a.c.fs * 1.0e6,
        win: if external_file {
          "Hann"
        } else {
          "Rectangular"
        },
        osr: 1.0,
        nh: 5,
        start: 0,
      },
      note: r.name + " · 数字位权重构",
    }
    analyze_record(generated_record(source), incoming_parameters(source.params))
  }
  {
    before: measure({ weights: a.c.weights, bias: 0.0, }, "raw"),
    after: measure(c, "calibrated"),
  }
}

///|
fn generated_record(source : GeneratedSource) -> SourceData = "%identity"

///|
#export_name("errorRms")
pub fn rms(r : @sar.Records, c : @sar.Coefficients) -> Double {
  @sar.rms(r, c)
}

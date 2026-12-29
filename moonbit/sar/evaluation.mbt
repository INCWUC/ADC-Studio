///|
/// Static transfer figures refer to the fitted circuit model. Dynamic
/// figures are derived from the independent validation decisions. They
/// need not improve together when minimizing the training RMS.
pub(all) struct Evaluation {
  coef : Coefficients
  raw_rms : Double
  rms : Double
  training_count : Int32
  validation_name : String
  window : String
  raw : FixedArray[Double]
  corrected : FixedArray[Double]
  before : @dsp.Spectrum
  after : @dsp.Spectrum
  original : Transfer
  fitted : Transfer
}

///|
/// Fit once on the training matrix and evaluate the two reconstructions
/// on exactly the same held-out samples. No validation sample contributes
/// to the fit, and rounding/clipping applies only to the reconstructed code.
pub fn evaluate(
  a : Network,
  training : Records,
  validation : Records,
  external : Bool,
) -> Result[Evaluation, String] {
  if training.masks.length() != training.x.length() ||
    validation.masks.length() != validation.x.length() {
    return Err("各列长度必须一致。")
  }
  let n = validation.x.length()
  if n < 64 || n > 65536 {
    return Err("校准文件需要 64–65,536 行。")
  }
  guard calibrate(a, training) is Some(coef) else {
    return Err(
      "判决矩阵不满秩。请扩大激励覆盖，检查固定列或重复位。",
    )
  }
  if !coef.valid(a.n) {
    return Err("拟合结果超出有效范围。")
  }
  let nominal : Coefficients = { weights: a.c.weights, bias: 0.0, }
  let raw_rms = rms(training, nominal)
  let fitted_rms = rms(training, coef)
  let raw = reconstruct_samples(a, validation, nominal)
  let corrected = reconstruct_samples(a, validation, coef)
  let window = if external { "Hann" } else { "Rectangular" }
  let p : @dsp.SpectrumConfig = {
    n,
    fs: a.c.fs * 1.0e6,
    window,
    osr: 1.0,
    orders: 5,
    search: Full,
    guard_bins: 0,
    radius: if external {
      2
    } else {
      0
    },
    frames: 1,
  }
  guard @dsp.analyze(raw, p) is Some(before) &&
    @dsp.analyze(corrected, p) is Some(after) else {
    return Err("采样段存在空值或非数值。")
  }
  guard transfer(a, nominal) is Some(original) &&
    transfer(a, coef) is Some(fitted) else {
    return Err("请核对校准系数。")
  }
  Ok({
    coef,
    raw_rms,
    rms: fitted_rms,
    training_count: training.x.length(),
    validation_name: validation.name,
    window,
    raw,
    corrected,
    before,
    after,
    original,
    fitted,
  })
}

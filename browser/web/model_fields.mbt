///|
/// Check the wire shape before invoking the same typed model validator
/// used for both engineering models and saved project settings. Dynamic
/// input can be missing, null, or a string where a number was expected.
fn[T] fields_of(value : T) -> Field = "%identity"

///|
fn Field::finite_list(self : Field) -> Bool {
  guard self.array() is Some(items) else { return false }
  items.iter().all(fn(v) { v.number().is_finite() })
}

///|
fn coeff_model(value : Field) -> @sar.Coefficients = "%identity"

///|
fn valid_weight_fields(value : Field, n : Int32) -> Bool {
  value.get("weights").finite_list() &&
  value.get("bias").number().is_finite() &&
  coeff_model(value).valid(n)
}

///|
fn sar_model(value : Field) -> @sar.Config = "%identity"

///|
fn sar_problem(v : Field) -> String {
  let shape = "目标 4–14 bit，比较次数为位宽至位宽 + 4。各位权需在 0.001 与满量程之间。"
  guard v.get("weights").array() is Some(weights) else { return shape }
  if v.get("centered").kind() != "boolean" ||
    !v.get("bits").integer() ||
    !v.get("weights").finite_list() {
    return shape
  }
  if !v.get("trim").finite_list() ||
    !v.get("pattern").strings() ||
    !valid_weight_fields(v.get("correction"), weights.length()) {
    return "请核对 SAR 各位配置和校准系数。"
  }
  if !v.integers(["sections", "seed", "runs", "epochs"]) ||
    !v.finite([
      "cu", "dummy", "density", "top", "bridgePar", "bottom", "sigma", "vref", "fs",
      "input", "tau", "time", "offset", "dLimit", "iLimit", "rate",
    ]) {
    return "SAR 参数超出范围。"
  }
  sar_model(v).issue()
}

///|
fn root_model(value : Field) -> @shaping.Design = "%identity"

///|
fn valid_root_fields(v : Field) -> Bool {
  for key in ["zeros", "poles"] {
    guard v.get(key).array() is Some(items) else { return false }
    if items.length() < 1 ||
      items.length() > 3 ||
      !items.iter().all(fn(item) { item.finite(["re", "im"]) }) {
      return false
    }
  }
  root_model(v).valid()
}

///|
fn loop_model(v : Field) -> @shaping.LoopConfig = "%identity"

///|
extern "js" fn expand_loop(v : Field) -> Field =
  #| v=>({...v,architecture:v?.loop})

///|
fn loop_problem(v : Field) -> String {
  let invalid = "闭环设计参数无效，请检查位数、OSR、相干频点和噪声设置。"
  for k in ["shared", "thermal", "quantized"] {
    if v.get(k).kind() != "boolean" {
      return invalid
    }
  }
  if !v.get("omit").strings() ||
    !v.integers(["bits", "n", "osr", "warm", "bin", "seed"]) ||
    !v.finite([
      "fs", "level", "gain", "leak", "alpha", "ciGain", "noise", "sampleNoise", "resNoise",
      "jitter", "limit", "temperature", "cs",
    ]) {
    return invalid
  }
  if !valid_root_fields(v.get("design")) {
    return "需要 1–3 对零极点，非实根需按共轭对排列。"
  }
  if loop_model(v).valid() {
    ""
  } else {
    invalid
  }
}

///|
fn tone_model(v : Field) -> @dsp.TonePlan = "%identity"

///|
#export_name("validTones")
pub fn valid_tone_fields(v : Field) -> Bool {
  v.integers(["count", "radius"]) &&
  v.get("auto").kind() == "boolean" &&
  v.finite(["low", "high"]) &&
  v.get("frequencies").finite_list() &&
  tone_model(v).valid()
}

///|
fn filter_model(v : Field) -> @dsp.FirPlan = "%identity"

///|
#export_name("validFilter")
pub fn valid_filter_fields(v : Field) -> Bool {
  if !v.integers(["factor", "taps"]) ||
    !v.finite(["pass"]) ||
    v.get("cyclic").kind() != "boolean" {
    return false
  }
  let p = filter_model(v)
  if p.factor == 0 {
    { ..p, factor: 2, }.valid()
  } else {
    p.valid()
  }
}

///|
fn valid_models(tools : Field) -> Bool {
  let tone = tools.get("tone-plan")
  let fir = tools.get("fir-plan")
  let roots = tools.get("roots")
  let loop_config = tools.get("ns-design")
  let sar = tools.get("sar-lab")
  (tone.missing() || valid_tone_fields(tone)) &&
  (fir.missing() || valid_filter_fields(fir)) &&
  (roots.missing() || valid_root_fields(roots)) &&
  (loop_config.missing() || loop_problem(expand_loop(loop_config)) == "") &&
  (sar.missing() || sar_problem(sar) == "")
}

///|
extern "js" fn invalid_fit(message : String) -> @sar.Evaluation =
  #| message=>{throw new Error(message)}

///|
#export_name("evaluateCalibration")
pub fn evaluate_calibration(
  a : @sar.Network,
  training : @sar.Records,
  validation : @sar.Records,
  external : Bool,
) -> @sar.Evaluation {
  match @sar.evaluate(a, training, validation, external) {
    Ok(v) => v
    Err(s) => invalid_fit(s)
  }
}

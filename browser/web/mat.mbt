///|
extern "js" fn invalid_mat(msg : String) -> FixedArray[@mat.Column] =
  #| msg=>{throw Error(msg)}

///|
#export_name("readMatrix")
pub fn read_matrix(
  bytes : Bytes,
  inflate : (Bytes, Int32, Int32, Int32) -> Bytes,
) -> FixedArray[@mat.Column] {
  @mat.read_mat(bytes, inflate~) catch {
    @mat.Invalid(message) => invalid_mat(message)
  }
}

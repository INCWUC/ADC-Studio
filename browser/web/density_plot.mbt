///|
pub(all) struct DensityDrawing {
  image : Illustration
  left : Double
  right : Double
  x0 : Int32
  x1 : Int32
  x : (Int32) -> Double
}

///|
#export_name("densityGraphic")
pub fn density_graphic(
  records : FixedArray[@linearity.Density],
  view : String,
  dc : Bool,
  ideal : Bool,
  narrow : Bool,
) -> DensityDrawing? {
  fn label(v : Double) -> String {
    if v.abs() >= 10000.0 {
      @format.metric(v / 1000.0, 1) + "k"
    } else if v.abs() > 99.0 {
      @format.short(v, 0)
    } else {
      @format.decimal(@format.significant(v, 3))
    }
  }
  guard @figure.density_plot(records, view, dc, ideal, narrow, label) is Some(r) else {
    return None
  }
  Some({
    image: illustration(r.drawing),
    left: r.left,
    right: r.right,
    x0: r.x0,
    x1: r.x1,
    x: r.x,
  })
}

///|
fn table_label(s : String) -> TableValue = "%identity"

///|
fn table_reading(n : Double) -> TableValue = "%identity"

///|
extern "js" fn table_blank() -> TableValue =
  #| () => undefined

///|
#export_name("densityRows")
pub fn density_rows(
  r : @linearity.Density,
  o : @linearity.Options,
  tag : String,
) -> FixedArray[FixedArray[TableValue]] {
  @report.density_table(r, o, tag, fn(c) {
    match c {
      Text(s) => table_label(s)
      Numeric(n) => table_reading(n)
      Empty => table_blank()
    }
  })
}

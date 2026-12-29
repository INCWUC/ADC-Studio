///|
#external
type TableValue

///|
extern "js" fn kind_of(v : TableValue) -> String =
  #| v => v == null ? 'empty' : typeof v

///|
extern "js" fn table_string(v : TableValue) -> String =
  #| v => String(v)

///|
extern "js" fn table_number(v : TableValue) -> Double =
  #| v => v

///|
fn cell(v : TableValue) -> @report.Cell {
  match kind_of(v) {
    "empty" => Empty
    "number" => Numeric(table_number(v))
    _ => Text(table_string(v))
  }
}

///|
#export_name("exportTable")
pub fn export_table(rows : FixedArray[FixedArray[TableValue]]) -> String {
  @report.csv(rows, cell, @format.decimal)
}

///|
#export_name("worksheet")
pub fn worksheet(rows : FixedArray[FixedArray[TableValue]]) -> String {
  @report.worksheet(rows, cell, @format.decimal)
}

///|
#export_name("csvChunks")
pub fn csv_chunks(
  header : String,
  n : Int32,
  line : (Int32) -> String,
) -> FixedArray[String] {
  @report.numeric_csv(header, n, line)
}

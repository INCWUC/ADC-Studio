///|
/// Differentiating text and numeric values is essential. A negative
/// voltage is a number, whereas a source name beginning with "-" is text.
pub(all) enum Cell {
  Empty
  Text(String)
  Numeric(Double)
}

///|
fn whitespace(c : Char) -> Bool {
  c.is_whitespace() || c == '\uFEFF'
}

///|
pub fn csv_field(cell : Cell, decimal : (Double) -> String) -> String {
  let s = match cell {
    Empty => ""
    Numeric(v) => if v.is_finite() { decimal(v) } else { "" }
    Text(value) => {
      let trimmed = value.trim_start_by(whitespace)
      let escape = trimmed.length() > 0 && "=+@-".contains_code_unit(trimmed[0])
      (if escape { "'" } else { "" }) + value.replace_all(old="\"", new="\"\"")
    }
  }
  "\"" + s + "\""
}

///|
/// Export a table with a UTF-8 signature and CRLF separators. Accept an
/// adapter for the source table so input rows need not be copied.
pub fn[T] csv(
  rows : FixedArray[FixedArray[T]],
  read : (T) -> Cell,
  decimal : (Double) -> String,
) -> String {
  let buffer = StringBuilder()
  buffer.write_char('\uFEFF')
  for i in 0..<rows.length() {
    if i > 0 {
      buffer.write_string("\r\n")
    }
    let row = rows[i]
    for j in 0..<row.length() {
      if j > 0 {
        buffer.write_char(',')
      }
      buffer.write_string(csv_field(read(row[j]), decimal))
    }
  }
  buffer.to_string()
}

///|
/// Numeric traces can exceed a million rows. Emit bounded chunks so the
/// browser can turn them into a Blob without a second full concatenation.
pub fn numeric_csv(
  header : String,
  n : Int32,
  line : (Int32) -> String,
) -> FixedArray[String] {
  let chunks = [header]
  let mut first = 0
  while first < n {
    let end = first + Int32::min(n - first, 4096)
    let data = StringBuilder()
    for i in first..<end {
      data.write_string("\r\n")
      data.write_string(line(i))
    }
    chunks.push(data.to_string())
    first = end
  }
  FixedArray::from_array(chunks[:])
}

///|
pub fn xml_escape(value : String) -> String {
  let out = StringBuilder()
  for c in value {
    match c {
      '&' => out.write_string("&amp;")
      '<' => out.write_string("&lt;")
      '>' => out.write_string("&gt;")
      '\t' | '\n' | '\r' => out.write_char(c)
      _ =>
        if c.to_int() >= 32 && c.to_int() != 65534 && c.to_int() != 65535 {
          out.write_char(c)
        }
    }
  }
  out.to_string()
}

///|
/// Convert a 1-based column into the bijective base-26 notation used in
/// A1 references. Column 27 is AA and column 703 is AAA.
pub fn column(n : Int32) -> String {
  if n <= 0 {
    return ""
  }
  let prefix = if n > 26 { column((n - 1) / 26) } else { "" }
  let at = (n - 1) % 26
  prefix + "ABCDEFGHIJKLMNOPQRSTUVWXYZ"[at:at + 1].to_owned()
}

///|
/// Build the PVT worksheet. Text is always an inline string, never a cell
/// formula. Missing measurements are omitted so spreadsheet filters and
/// numeric aggregates continue to work without sentinel values.
pub fn[T] worksheet(
  rows : FixedArray[FixedArray[T]],
  read : (T) -> Cell,
  decimal : (Double) -> String,
) -> String {
  let columns = if rows.length() == 0 { 0 } else { rows[0].length() }
  let out = StringBuilder()
  out.write_string(
    "<worksheet xmlns=\"http://schemas.openxmlformats.org/spreadsheetml/2006/main\"><sheetViews><sheetView workbookViewId=\"0\"><pane xSplit=\"1\" ySplit=\"1\" topLeftCell=\"B2\" activePane=\"bottomRight\" state=\"frozen\"/></sheetView></sheetViews><cols>",
  )
  for i in 0..<columns {
    let width = match i {
      0 | 19 | 20 | 21 => "42"
      _ => "18"
    }
    let k = (i + 1).to_string()
    out.write_string(
      "<col min=\"" +
      k +
      "\" max=\"" +
      k +
      "\" width=\"" +
      width +
      "\" customWidth=\"1\"/>",
    )
  }
  out.write_string("</cols><sheetData>")
  for i in 0..<rows.length() {
    let n = (i + 1).to_string()
    let style = if i == 0 { "1" } else { "0" }
    out.write_string("<row r=\"" + n + "\">")
    let values = rows[i]
    for j in 0..<values.length() {
      let cell = read(values[j])
      if cell is Empty {
        continue
      }
      if cell is Numeric(v) && !v.is_finite() {
        continue
      }
      out.write_string("<c r=\"" + column(j + 1) + n + "\" s=\"" + style + "\"")
      match cell {
        Numeric(v) => out.write_string("><v>" + decimal(v) + "</v></c>")
        Text(s) =>
          out.write_string(
            " t=\"inlineStr\"><is><t xml:space=\"preserve\">" +
            xml_escape(s) +
            "</t></is></c>",
          )
        Empty => ()
      }
    }
    out.write_string("</row>")
  }
  out.write_string("</sheetData>")
  if columns > 0 {
    let last = column(columns) + rows.length().to_string()
    out.write_string("<autoFilter ref=\"A1:" + last + "\"/>")
  }
  out.write_string("</worksheet>")
  out.to_string()
}

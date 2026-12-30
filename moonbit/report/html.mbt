///|
/// Quote data in both HTML text and double-quoted attribute values.
/// Do not substitute into user text in a later pass.
pub fn html_escape(s : String) -> String {
  xml_escape(s).replace_all(old="\"", new="&quot;")
}

///|
/// Mobile rows use the same headings as the desktop table. Refuse
/// malformed rows rather than silently shifting physical units.
pub fn html_table(
  kind : String,
  columns : FixedArray[String],
  rows : FixedArray[FixedArray[String]],
) -> String? {
  if columns.length() == 0 {
    return None
  }
  let html = StringBuilder()
  html.write_string("<table class=\"" + html_escape(kind) + "\"><thead><tr>")
  let headers = FixedArray::makei(columns.length(), fn(i) {
    html_escape(columns[i])
  })
  for label in headers {
    html.write_string("<th scope=\"col\">" + label + "</th>")
  }
  html.write_string("</tr></thead><tbody>")
  for row in rows {
    if row.length() != headers.length() {
      return None
    }
    html.write_string("<tr>")
    for k in 0..<row.length() {
      html.write_string(
        "<td data-field=\"" + headers[k] + "\">" + html_escape(row[k]) + "</td>",
      )
    }
    html.write_string("</tr>")
  }
  html.write_string("</tbody></table>")
  Some(html.to_string())
}

///|
/// For a printable full-band trace select the maximum of each display
/// bucket after DC. Buckets are disjoint and include the final bin.
pub fn peak_hold(
  spectrum : FixedArray[Double],
  columns : Int32,
  floor : Double,
) -> FixedArray[Double] {
  let bins = spectrum.length() - 1
  if columns < 1 || bins < 1 || !floor.is_finite() {
    return []
  }
  let width = Int32::min(columns, bins)
  let result = FixedArray::make(width, floor)
  let mut start = 1
  for i in 0..<width {
    let end = ((i + 1).to_double() * bins.to_double() / width.to_double())
      .floor()
      .to_int()
    for j in start..<=end {
      if spectrum[j] > result[i] {
        result[i] = spectrum[j]
      }
    }
    start = end + 1
  }
  result
}

///|
fn flatten_cells(
  table : FixedArray[FixedArray[@report.Cell]],
  blank~ : TableValue = table_blank(),
) -> FixedArray[FixedArray[TableValue]] {
  FixedArray::makei(table.length(), fn(i) {
    let row = table[i]
    FixedArray::makei(row.length(), fn(k) {
      match row[k] {
        Text(s) => table_label(s)
        Numeric(v) => table_reading(v)
        Empty => blank
      }
    })
  })
}

///|
#export_name("harmonicTable")
pub fn harmonic_table(
  tones : FixedArray[@dsp.Tone],
) -> FixedArray[FixedArray[TableValue]] {
  flatten_cells(@report.tone_rows(tones))
}

///|
#export_name("spurTable")
pub fn spur_table(
  spurs : FixedArray[@dsp.Spur],
) -> FixedArray[FixedArray[TableValue]] {
  flatten_cells(@report.spur_rows(spurs))
}

///|
#export_name("toneStatus")
pub fn tone_status(t : @dsp.Tone) -> String {
  @report.tone_status(t, false)
}

///|
#export_name("resolvedTone")
pub fn resolved_tone(t : @dsp.Tone) -> Bool {
  @report.resolved(t)
}

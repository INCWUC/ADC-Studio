///|
pub fn resolved(t : @dsp.Tone) -> Bool {
  !t.empty && !t.overlap && !t.edge
}

///|
pub fn tone_status(t : @dsp.Tone, english : Bool) -> String {
  if t.empty {
    if english {
      "No signal"
    } else {
      "未检出"
    }
  } else if t.overlap {
    if english {
      "Overlap"
    } else {
      "重合"
    }
  } else if t.edge {
    if english {
      "Band edge"
    } else {
      "跨带宽边界"
    }
  } else if t.inside {
    if english {
      "Included"
    } else {
      "带内"
    }
  } else if english {
    "Out of band"
  } else {
    "带外"
  }
}

///|
/// Preserve missing measurements as empty labels, including the relative
/// level of an otherwise resolved harmonic if the fundamental overlaps DC.
pub fn tone_rows(tones : FixedArray[@dsp.Tone]) -> FixedArray[FixedArray[Cell]] {
  FixedArray::makei(tones.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("Order"),
        Text("Frequency_Hz"),
        Text("Bin"),
        Text("dBFS"),
        Text("dBc"),
        Text("Status"),
      ]
    }
    let t = tones[i - 1]
    [
      Numeric(t.order.to_double()),
      if t.empty {
        Text("")
      } else {
        Numeric(t.freq)
      },
      if t.empty {
        Text("")
      } else {
        Numeric(t.bin.to_double())
      },
      if resolved(t) {
        Numeric(t.db)
      } else {
        Text("")
      },
      if resolved(t) && resolved(tones[0]) {
        Numeric(t.dbc)
      } else {
        Text("")
      },
      Text(tone_status(t, true)),
    ]
  })
}

///|
pub fn spur_rows(spurs : FixedArray[@dsp.Spur]) -> FixedArray[FixedArray[Cell]] {
  FixedArray::makei(spurs.length() + 1, fn(i) {
    if i == 0 {
      return [
        Text("Rank"),
        Text("Frequency_Hz"),
        Text("Bin"),
        Text("dBFS"),
        Text("dBc"),
        Text("Harmonic"),
      ]
    }
    let t = spurs[i - 1]
    let label = if t.order == 0 { "" } else { "H" + t.order.to_string() }
    [
      Numeric(i.to_double()),
      Numeric(t.freq),
      Numeric(t.bin.to_double()),
      Numeric(t.db),
      Numeric(t.dbc),
      Text(label),
    ]
  })
}

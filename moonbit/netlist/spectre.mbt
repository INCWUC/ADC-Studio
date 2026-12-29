///|
/// Spectre capacitor networks. The host supplies the numeric formatters
/// to preserve simulator text precision and the user's decimal convention.
pub(all) struct Branch {
  label : String
  capacitance : Double
  node : String
}

///|
pub(all) struct Subcircuit {
  parts : FixedArray[Branch]
  net : String
}

///|
pub fn cdac(
  a : @design.Capacitors,
  parasitic : Double,
  precision : (Double, Int32) -> String,
  decimal : (Double) -> String,
) -> Subcircuit {
  let parts : FixedArray[Branch] = FixedArray::makei(a.physical.length(), fn(
    i,
  ) {
    let label = if i < a.topN {
      "B" + i.to_string()
    } else {
      "T" + (i - a.topN).to_string()
    }
    {
      label,
      node: if i < a.lsb {
        "lo"
      } else {
        "top"
      },
      capacitance: a.physical[i],
    }
  })
  let pins = parts.iter().map(fn(p) { p.label }).join(" ")
  let lines = [
    "simulator lang=spectre",
    "// Capacitive DAC core. Externally drive bottom-plate pins B/T.",
    "subckt adc_cdac (top " + pins + " vss)",
  ]
  fn capacitor(name : String, nodes : String, value : Double) -> Unit {
    lines.push(
      "C" + name + " (" + nodes + ") capacitor c=" + precision(value, 10) + "f",
    )
  }
  for p in parts {
    capacitor(p.label, p.node + " " + p.label, p.capacitance)
  }
  capacitor("d", if a.lsb > 0 { "lo vss" } else { "top vss" }, a.dmy)
  if a.lsb > 0 {
    capacitor("bridge", "top lo", a.bridge)
  }
  if parasitic != 0.0 {
    let c = decimal(parasitic) + "f"
    lines.push("Cp (top vss) capacitor c=" + c)
    if a.lsb > 0 {
      lines.push("Cpl (lo vss) capacitor c=" + c)
    }
  }
  lines.push("ends adc_cdac")
  { parts, net: lines.iter().join("\n"), }
}

///|
/// Export physical capacitor and bridge values on both sides, in the
/// original comparator decision order. Zero parasitics are omitted.
pub fn differential(
  a : @sar.Network,
  precision : (Double, Int32) -> String,
) -> String {
  let c = a.c
  let ports = Array::makei(a.n, fn(i) {
    let k = (i + 1).to_string()
    "p" + k + " n" + k
  })
  let lines = [
    "simulator lang=spectre",
    "// ADC Studio - drive the bottom ports and add external switches and sampling.",
    "// Decision order D1 ... D" +
    a.n.to_string() +
    "; all C in fF. P/N mismatch seed " +
    c.seed.to_string(),
    "subckt sar_cdac (tp tn " + ports.iter().join(" ") + " vss)",
  ]
  for side in ["p", "n"] {
    let d = if side == "p" { a.p } else { a.m }
    fn top(k : Int32) -> String {
      if k == 0 {
        "t" + side
      } else {
        side + "x" + k.to_string()
      }
    }
    fn cap(id : String, x : String, y : String, v : Double) -> Unit {
      if v > 0.0 {
        lines.push(
          "C" +
          side +
          id +
          " (" +
          x +
          " " +
          y +
          ") capacitor c=" +
          precision(v, 12) +
          "f",
        )
      }
    }
    for i in 0..<d.caps.length() {
      let pin = side + (i + 1).to_string()
      cap("b" + i.to_string(), top(a.group[i]), pin, d.caps[i])
      cap("bp" + i.to_string(), pin, "vss", d.caps[i] * c.bottom / 100.0)
    }
    cap("d", top(c.sections - 1), "vss", d.dummy)
    cap("t", top(0), "vss", c.top)
    for k in 0..<d.bridges.length() {
      cap("br" + k.to_string(), top(k), top(k + 1), d.bridges[k])
      cap("x" + k.to_string(), top(k + 1), "vss", c.bridgePar)
    }
  }
  lines.push("ends sar_cdac")
  lines.iter().join("\n")
}

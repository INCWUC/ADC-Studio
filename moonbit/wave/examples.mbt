///|
/// Reproducible time-domain fixtures. The shared clock and independent
/// XY timelines reconstruct the same coherent 83-cycle input. Formatting
/// is supplied by the host so the label and precision conventions can be
/// used by both command-line and browser tools.
pub fn cadence_example(
  kind : String,
  scientific : (Double, Int32) -> String,
  precision : (Double, Int32) -> String,
  decimal : (Double) -> String,
) -> String {
  let rows = StringBuilder()
  fn line(text : String) -> Unit {
    rows.write_string(text)
    rows.write_string("\r\n")
  }
  fn phase(i : Int32) -> Double {
    2.0 * @math.PI * 83.0 * i.to_double() / 1024.0
  }
  fn code(i : Int32) -> Int32 {
    (2048.0 * (1.0 + 0.95 * @math.sin(phase(i)))).floor().to_int()
  }
  fn sec(ns : Int32) -> String {
    scientific(ns.to_double() * 1.0e-9, 10)
  }
  match kind {
    "spectre" => {
      line("time (s),\"/DOUT<11:0>\"")
      for i in 0..<1024 {
        line(sec(i * 100 + 20) + "," + code(i).to_string())
      }
    }
    "viva" => {
      line(
        "\"/VOUTP X\",\"/VOUTP Y\",\"/VOUTN X\",\"/VOUTN Y\",\"/CLK X\",\"/CLK Y\"",
      )
      let positive = [0, 3, 14, 51, 95]
      let negative = [0, 4, 9, 53, 93]
      let edges = [0, 19, 21, 69, 71]
      for i in 0..<1024 {
        let x = phase(i)
        let diff = 0.8 * @math.sin(x) + 0.00008 * @math.sin(2.0 * x + 0.4)
        let p = precision(0.6 + 0.5 * diff, 15)
        let q = precision(0.6 - 0.5 * diff, 15)
        for j in 0..<5 {
          let clock = if j == 2 || j == 3 { "1.2" } else { "0" }
          line(
            sec(i * 100 + positive[j]) +
            "," +
            p +
            "," +
            sec(i * 100 + negative[j]) +
            "," +
            q +
            "," +
            sec(i * 100 + edges[j]) +
            "," +
            clock,
          )
        }
      }
    }
    _ => {
      let order = [0, 3, 7, 10, 4, 1, -1, 11, 2, 9, 5, 6, 8]
      let edges = [18, 22, 48, 52]
      line(";Version, 1, 0")
      line(
        ";" +
        order
        .iter()
        .map(fn(k) {
          if k < 0 {
            "/EOC"
          } else {
            "/DOUT<" + k.to_string() + ">"
          }
        })
        .join(";"),
      )
      for field in ["X, Y", "Re, Re", "time, V", "ns, V"] {
        line(";" + order.iter().map(fn(_) { field }).join(";"))
      }
      // The clock has more samples than each data trace. Preserve trailing
      // empty fields in a ragged pair instead of fabricating logic levels.
      for j in 0..<4096 {
        let z = j / 2
        let word = if z < 1024 { code(z) } else { 0 }
        let fields = order.map(fn(k) {
          if k < 0 {
            let high = j % 4 == 1 || j % 4 == 2
            return (j / 4 * 100 + edges[j % 4]).to_string() +
              "," +
              (if high { "1.2" } else { "0" })
          }
          if z >= 1024 {
            return ","
          }
          let t = (z * 100 + (if j % 2 == 1 { 97 } else { 1 })).to_double() +
            k.to_double() * 0.125
          decimal(t) + "," + (if (word & (1 << k)) != 0 { "1.2" } else { "0" })
        })
        line(fields.iter().join(","))
      }
    }
  }
  rows.to_string()
}

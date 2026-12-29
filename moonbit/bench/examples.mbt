///|
/// Deterministic synthetic records used by the offline delay and PVT
/// tutorials. Generate them from the same sampler in JS and Wasm GC.
pub fn delay_csv() -> String {
  let out = StringBuilder()
  out.write_string("time_ns,EOC,DOUT<11:0>")
  fn code(i : Int32) -> Int32 {
    (2048.0 *
    (1.0 + 0.95 * @math.sin(2.0 * @math.PI * 83.0 * i.to_double() / 1024.0)))
    .floor()
    .to_int()
  }
  let edges = [
    (0, 0, 0),
    (9, 0, 15),
    (11, 1, 63),
    (14, 1, 255),
    (18, 1, 1023),
    (22, 1, 4095),
    (45, 1, 4095),
    (47, 0, 4095),
    (99, 0, 4095),
  ]
  let mut previous = code(-1)
  for i in 0..<1024 {
    let sample = code(i)
    for edge in edges {
      let (t, level, mask) = edge
      let word = (sample & mask) | (previous & (4095 - mask))
      out.write_string(
        "\n" +
        (100 * i + t).to_string() +
        "," +
        level.to_string() +
        "," +
        word.to_string(),
      )
    }
    previous = sample
  }
  out.to_string()
}

///|
pub(all) struct Example {
  name : String
  text : String
}

///|
pub fn batch_csv() -> FixedArray[Example] {
  let noise = @dsp.normal(320)
  let profiles = [
    ("TT_1.8V_27C", 0.00006, 0.00006),
    ("SS_1.62V_125C", 0.00052, 0.00046),
    ("FF_1.98V_-40C", 0.00019, 0.00013),
    ("FS_1.8V_27C", 0.00012, 0.00009),
    ("SF_1.8V_27C", 0.00013, 0.00024),
  ]
  FixedArray::makei(profiles.length(), fn(i) {
    let (name, sigma, hd2) = profiles[i]
    let out = StringBuilder()
    out.write_string("time_ns,DOUT<11:0>")
    for j in 0..<4096 {
      let x = 2.0 * @math.PI * 251.0 * j.to_double() / 4096.0
      let v = 2048.0 *
        (1.0 + 0.94 * @math.sin(x) + sigma * noise() + hd2 * @math.sin(2.0 * x))
      out.write_string(
        "\n" + (j * 100).to_string() + "," + v.floor().to_int().to_string(),
      )
    }
    { name: name + ".csv", text: out.to_string(), }
  })
}

///|
test "inclusive limits and non-negative decimal fields" {
  let same = fn(v : Double) { v }
  let b : @bench.Bounds = { min: "1", max: "10", unit: 2, }
  let r = @bench.interval(b, same)
  assert_true(r.active)
  assert_eq(r.low, 1.0e6)
  assert_eq(r.high, 1.0e7)
  assert_eq(
    @bench.interval({ ..b, min: "11", }, same).error,
    "下限不能高于上限",
  )
  assert_eq(
    @bench.interval({ ..b, min: "0x12", }, same).error,
    "请输入非负数",
  )
  let blank = @bench.interval(@bench.presets("bw")[0], same)
  assert_false(blank.active)
  assert_false(blank.high.is_finite())
  let unit = @bench.convert_unit(b, 1, same, fn(x) { x.to_int().to_string() })
  assert_eq(unit.min, "1000")
  assert_eq(unit.max, "10000")
}

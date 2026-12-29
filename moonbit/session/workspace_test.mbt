///|
test "templates retain design settings but exclude acquisitions and results" {
  let s : @session.Workspace[Int32] = @session.Workspace::new()
  for key in @session.project_keys(false) {
    s.write(key, 1)
  }
  s.write("temporary", 2)
  let template : Map[String, Int32] = Map([])
  s.save(true, fn(k, x) { template[k] = x })
  assert_true(template.contains("fir-plan"))
  assert_true(template.contains("pvt-limits"))
  for k in ["map-types", "pvt-traces", "sar-training", "temporary", "pvt-data"] {
    assert_false(template.contains(k))
  }
  let all : Map[String, Int32] = Map([])
  s.save(false, fn(k, x) { all[k] = x })
  assert_true(all.contains("map-types"))
  assert_eq(all.length(), @session.project_keys(false).length())
  assert_eq(template.length(), @session.project_keys(true).length())
}

///|
test "tool handoff is lazy and restoration clears unpublished inputs" {
  let state : @session.Workspace[Int32] = @session.Workspace::new()
  state.write("map-page", 5)
  state.write("local-layout", 3)
  state.write("root-bits", 8)
  state.write("sar-training", 1)
  state.prepare("root-bits", fn() { 2 }, fn(v) { v + 1 })
  assert_eq(state.read("root-bits", fn() { 0 }), 9)
  state.load(fn(key) { key == "root-bits" }, fn(_) { 12 })
  assert_eq(state.read("root-bits", fn() { 0 }), 12)
  assert_eq(state.read("map-page", fn() { 1 }), 1)
  assert_eq(state.read("sar-training", fn() { 0 }), 0)
  assert_eq(state.read("local-layout", fn() { 0 }), 3)
}

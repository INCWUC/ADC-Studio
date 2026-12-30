///|
test "drop dispatch handles projects before multi-file PVT inputs and single waveform imports" {
  assert_eq(@session.drop_target("RUN.ADCPROJ", 2, "pvt"), "project")
  assert_eq(@session.drop_target("a.csv", 2, "fft"), "pvt")
  assert_eq(@session.drop_target("a.csv", 1, "pvt"), "pvt")
  assert_eq(@session.drop_target("a.csv", 1, "wave"), "import")
  assert_eq(@session.drop_target("a.csv", 0, "fft"), "")
}

///|
test "shortcuts honor text entry and route changes reveal the active group" {
  assert_eq(@session.shortcut("K", true, "DIV"), "search")
  assert_eq(@session.shortcut("s", true, "INPUT"), "project")
  assert_eq(@session.shortcut("?", false, "TEXTAREA"), "")
  assert_eq(@session.shortcut("?", false, "BUTTON"), "help")
  let closed = @session.fold_group(["second"], "first", false)
  assert_eq(closed.length(), 2)
  let opened = @session.fold_group(closed, "first", true)
  assert_eq(opened[0], "second")
  assert_eq(@session.fold_group(opened, "second", false).length(), 0)
  assert_true(@session.data_tool("fft"))
  assert_true(@session.affected_by_draft("export"))
  assert_false(@session.affected_by_draft("power"))
}

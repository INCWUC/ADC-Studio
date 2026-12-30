///|
test "shared samples and input files count once by identity even when their sizes match" {
  let items : FixedArray[@session.Allocation[Int32]] = [
    { handle: 1, bytes: 64, },
    { handle: 1, bytes: 64, },
    { handle: 2, bytes: 64, },
    { handle: 3, bytes: 24, },
  ]
  assert_eq(@session.unique_size(items, fn(a, b) { a == b }), 152.0)
}

///|
test "rename excludes the current record but cannot restore another record's active name" {
  let labels : FixedArray[String] = ["A", "B", "C"]
  assert_false(@session.title_taken(labels, 1, "D", "  B "))
  assert_true(@session.title_taken(labels, 1, "D", " A "))
  assert_true(@session.title_taken(labels, 1, "C", " "))
  assert_false(@session.title_taken(labels, 1, "D", ""))
}

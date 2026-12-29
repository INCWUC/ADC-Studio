///|
test "query normalization and whole-word acronyms" {
  let text = @literature.index_text(
    "Noise-shaped SAR with passive error feedback, k T / C and time-interleaved ADC",
  )
  assert_true(@literature.matcher("NS SAR EF 无源 TI")(text))
  assert_true(@literature.matcher("kt/c 误差反馈")(text))
  assert_false(@literature.matcher("ef")(@literature.index_text("reference")))
  assert_eq(
    @literature.normalize("TCAS - II  TCAS I OJ-SSCS"),
    "tcas2 tcas1 ojsscs",
  )
  assert_eq(
    @literature.normalize("DOI: https://doi.org/10.1/PAPER"),
    "10.1/paper",
  )
}

///|
test "DOI joins are one to many and never join empty identifiers" {
  let points = @literature.link_points(["A", "b", "a ", ""], ["a", "B", "", "X"])
  assert_eq(points[0].length(), 2)
  assert_eq(points[0][1], 2)
  assert_eq(points[1][0], 1)
  assert_eq(points[2].length(), 0)
  assert_eq(points[3].length(), 0)
}

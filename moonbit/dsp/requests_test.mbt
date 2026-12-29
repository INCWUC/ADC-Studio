///|
test "draft validation precedes all integer casts" {
  let p : @dsp.Draft = {
    fs: 1.0e6,
    n: 4096,
    osr: 1,
    start: 0,
    frames: 1,
    dcBins: 0,
    radius: 2,
    nh: 5,
    manual: true,
    fin: 1.0e5,
  }
  assert_true(p.issue(4096) is None)
  assert_true({ ..p, frames: 0.9, }.issue(4096) is Some(Frames))
  assert_true({ ..p, n: 127.5, }.issue(4096) is Some(Length))
  assert_true({ ..p, dcBins: 2040, }.issue(4096) is Some(LowBand))
  assert_true({ ..p, fin: 500000, }.issue(4096) is Some(Input))
  assert_true({ ..p, fin: 1, }.issue(4096) is Some(Blocked))
  assert_true({ ..p, frames: 2, }.issue(8191) is Some(TooShort))
  assert_true(
    { ..p, radius: @double.not_a_number, }.issue(4096) is Some(Radius),
  )
}

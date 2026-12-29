///|
test "integer coding at all supported widths" {
  for bits in [1, 8, 12, 24, 32] {
    let half = @math.pow(2.0, (bits - 1).to_double())
    let rate = 1.0e6
    let offset = Record::from_codes([0.0, half, half * 2.0 - 1.0], bits, rate)
    let signed = Record::from_codes(
      [-half, 0.0, half - 1.0],
      bits,
      rate,
      encoding=SignedInteger,
    )
    let twos = Record::from_codes(
      [half, 0.0, half - 1.0],
      bits,
      rate,
      encoding=TwosComplement,
    )
    for i in 0..<3 {
      assert_eq(offset.samples[i], signed.samples[i])
      assert_eq(offset.samples[i], twos.samples[i])
    }
  }
}

///|
test "invalid words, sample rate and short records" {
  for code in [-1.0, 0.25, 256.0] {
    let bad = try {
      ignore(Record::from_codes([1.0, code], 8, 1000.0))
      false
    } catch {
      InvalidCode(i) => i == 1
      _ => false
    }
    assert_true(bad)
  }
  let rate = try {
    ignore(Record::from_codes([], 8, 0.0))
    false
  } catch {
    InvalidRate(_) => true
    _ => false
  }
  assert_true(rate)
  let short = Record::from_codes(FixedArray::make(127, 128.0), 8, 1.0e6)
  let bad = try {
    ignore(short.spectrum(64, frames=2))
    false
  } catch {
    InsufficientSamples => true
    _ => false
  }
  assert_true(bad)
}

///|
test "odd FFT with an offset and two non-overlapping frames" {
  let n = 1001
  let samples = FixedArray::makei(2 * n + 7, fn(i) {
    0.75 *
    @math.sin(2.0 * @math.PI * 53.0 * (i - 7).to_double() / n.to_double())
  })
  let record : Record = { samples, rate_hz: 1001000.0, }
  let r = record.spectrum(n, start=7, frames=2, frequency_hz=53000.0)
  assert_eq(r.peak, 53)
  assert_eq(r.segments.length(), 2)
  assert_true((r.tones[0].freq - 53000.0).abs() < 1.0e-8)
}

///|
test "histogram filters nonfinite values and handles identical points" {
  assert_true(
    @bench.histogram([@double.not_a_number, @double.infinity]) is None,
  )
  let one = @bench.histogram([1, 1, 1]).unwrap()
  assert_eq(one.buckets.length(), 1)
  assert_eq(one.maximum, 3)
  let many = @bench.histogram([1, 2, 3, 4, 5, 6, 7, 8, 9]).unwrap()
  assert_eq(many.buckets.length(), 4)
  assert_eq(many.buckets[3].count, 3)
  assert_eq(many.count, 9)
  assert_eq(@bench.toggle_case([0, 1, 2, 3, 4, 5], 6).length(), 6)
  assert_eq(@bench.toggle_case([2, 3, 5], 3)[1], 5)
}

///|
test "a four-record comparison can remove an item when full and preserves insertion order" {
  let picked : FixedArray[Int32] = [7, 2, 11, 3]
  let refused = @bench.toggle_case(picked, 1, limit=4)
  assert_eq(refused.length(), 4)
  let next = @bench.toggle_case(
    @bench.toggle_case(picked, 2, limit=4),
    1,
    limit=4,
  )
  assert_eq(next[0], 7)
  assert_eq(next[1], 11)
  assert_eq(next[2], 3)
  assert_eq(next[3], 1)
  assert_eq(picked[1], 2)
}

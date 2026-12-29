///|
fn sample(title : String, demo : Bool) -> @session.Record[String, Int32] {
  { value: title, title, demo, applied: 1, draft: None, }
}

///|
test "selection preserves draft and applying clears it" {
  let b = @session.Book::new([sample("demo", true), sample("file", false)], 1).unwrap()
  let edited = b.edit(Some(12))
  assert_eq(edited.uncommitted(), 1)
  assert_eq(edited.records[1].applied, 1)
  let changed = edited.select(0).apply(10)
  assert_eq(changed.select(1).records[1].draft.unwrap(), 12)
  assert_eq(changed.select(1).apply(12).uncommitted(), 0)
  assert_eq(b.uncommitted(), 0)
  assert_eq(b.snapshot(true, false).records.length(), 0)
  assert_eq(b.snapshot(false, false).active, 0)
  assert_eq(b.select(0).snapshot(false, false).records.length(), 2)
  assert_eq(b.select(0).snapshot(false, true).records.length(), 1)
}

///|
test "named collisions, capacity, replacement and removal" {
  let mut book = @session.Book::new([sample("demo", true)], 0).unwrap()
  let name = fn(_v : String, t : String) { t }
  let item = sample("same", false)
  for _ in 0..<8 {
    book = book.insert(item, -1, -1, name).unwrap()
  }
  assert_eq(book.records[0].title, "same · 8")
  assert_true(book.insert(item, -1, -1, name) is None)
  let replaced = book.insert(item, -1, 3, name).unwrap()
  assert_eq(replaced.users(), 8)
  assert_eq(replaced.records[0].title, "same · 5")
  let other = replaced.select(2).remove(0)
  assert_eq(other.selected, 1)
  assert_eq(other.records[1].value, replaced.records[2].value)
  let cleared = other.remove(-1)
  assert_eq(cleared.users(), 0)
  assert_eq(cleared.records[0].title, "demo")
  assert_true(cleared.insert(item, -1, 0, name) is None)
}

///|
/// The bounded record list owns its active settings and applied/draft
/// distinction. The browser can supply opaque handles for large data sets.
pub const RECORD_LIMIT = 8

///|
pub(all) struct Record[T, P] {
  value : T
  title : String
  demo : Bool
  applied : P
  draft : P?
}

///|
pub(all) struct Book[T, P] {
  records : FixedArray[Record[T, P]]
  selected : Int32
}

///|
pub fn[T, P] Book::new(
  records : FixedArray[Record[T, P]],
  selected : Int32,
) -> Book[T, P]? {
  if selected < 0 || selected >= records.length() {
    return None
  }
  let count = records.iter().filter(fn(x) { !x.demo }).count()
  if count > RECORD_LIMIT {
    return None
  }
  Some({ records, selected, })
}

///|
pub fn[T, P] Book::users(self : Book[T, P]) -> Int32 {
  self.records.iter().filter(fn(x) { !x.demo }).count()
}

///|
pub fn[T, P] Book::uncommitted(self : Book[T, P]) -> Int32 {
  self.records.iter().filter(fn(x) { x.draft is Some(_) }).count()
}

///|
pub fn[T, P] Book::select(self : Book[T, P], index : Int32) -> Book[T, P] {
  if index < 0 || index >= self.records.length() {
    return self
  }
  { ..self, selected: index, }
}

///|
pub fn[T, P] Book::update(
  self : Book[T, P],
  index : Int32,
  next : Record[T, P],
) -> Book[T, P] {
  if index < 0 ||
    index >= self.records.length() ||
    self.records[index].demo != next.demo {
    return self
  }
  let records = self.records.copy()
  records[index] = next
  { ..self, records, }
}

///|
pub fn[T, P] Book::edit(self : Book[T, P], draft : P?) -> Book[T, P] {
  let i = self.selected
  self.update(i, { ..self.records[i], draft, })
}

///|
pub fn[T, P] Book::apply(self : Book[T, P], applied : P) -> Book[T, P] {
  let i = self.selected
  self.update(i, { ..self.records[i], applied, draft: None, })
}

///|
/// Insert the new source first, retaining the remaining order. A replacement
/// and an existing source are identified by position rather than filename.
pub fn[T, P] Book::insert(
  self : Book[T, P],
  next : Record[T, P],
  existing : Int32,
  replace : Int32,
  rename : (T, String) -> T,
) -> Book[T, P]? {
  let n = self.records.length()
  if existing < -1 || existing >= n || replace < -1 || replace >= n {
    return None
  }
  if replace >= 0 && self.records[replace].demo {
    return None
  }
  if replace < 0 && existing < 0 && !next.demo && self.users() >= RECORD_LIMIT {
    return None
  }
  let kept : Array[Record[T, P]] = []
  let labels : Map[String, Bool] = Map([])
  for i in 0..<n {
    if i == existing || i == replace {
      continue
    }
    let record = self.records[i]
    labels[record.title] = true
    kept.push(record)
  }
  let mut item = if existing >= 0 { self.records[existing] } else { next }
  if labels.contains(item.title) {
    let end = Int32::min(item.title.length(), 58)
    let prefix = item.title[:end].to_owned() + " · "
    let mut number = 2
    while labels.contains(prefix + number.to_string()) {
      number += 1
    }
    let title = prefix + number.to_string()
    item = { ..item, title, value: rename(item.value, title), }
  }
  let records = FixedArray::makei(kept.length() + 1, fn(i) {
    if i == 0 {
      item
    } else {
      kept[i - 1]
    }
  })
  Book::new(records, 0)
}

///|
/// -1 denotes all user records. A removal may change the active item only
/// when it was itself removed. Always retain at least one source.
pub fn[T, P] Book::remove(self : Book[T, P], index : Int32) -> Book[T, P] {
  if index < -1 || index >= self.records.length() {
    return self
  }
  let remaining : Array[Record[T, P]] = []
  let mut active = 0
  for i in 0..<self.records.length() {
    let r = self.records[i]
    if r.demo || (index >= 0 && index != i) {
      if i == self.selected {
        active = remaining.length()
      }
      remaining.push(r)
    }
  }
  if remaining.is_empty() {
    return self
  }
  { records: FixedArray::from_array(remaining[:]), selected: active, }
}

///|
pub(all) struct Selection[T, P] {
  records : FixedArray[Record[T, P]]
  active : Int32
}

///|
/// Template exports have no record blocks. A compact snapshot includes
/// only the active record; full snapshots skip unused built-in demos.
pub fn[T, P] Book::snapshot(
  self : Book[T, P],
  template : Bool,
  compact : Bool,
) -> Selection[T, P] {
  let records : Array[Record[T, P]] = []
  let mut active = -1
  if !template {
    for i in 0..<self.records.length() {
      let r = self.records[i]
      if self.selected == i {
        active = records.length()
      }
      if i == self.selected || (!compact && !r.demo) {
        records.push(r)
      }
    }
  }
  { records: FixedArray::from_array(records[:]), active, }
}

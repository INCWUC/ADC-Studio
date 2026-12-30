///|
/// The kernel stores typed parameters separately from the original File,
/// samples and optional import metadata. Preserve browser object identity.
pub(all) struct Recording {
  bits : Int32?
  capture : Take?
  initialParams : Applied?
  samples : FixedArray[Double]
  times : FixedArray[Double]?
  localFile : @r.File?
  note : String?
  name : String
  params : Applied
}

///|
extern "js" fn record_title(s : Recording) -> String =
  #| s => s.alias || s.name

///|
extern "js" fn is_example(s : Recording) -> Bool =
  #| s => !!s.demo

///|
extern "js" fn named_record(s : Recording, title : String) -> Recording =
  #| (s,alias)=>({...s,alias})

///|
extern "js" fn serialize_params(p : Applied) -> String =
  #| p => JSON.stringify(p)

///|
type Notebook = @session.Book[Recording, Applied]

///|
fn entry(s : Recording) -> @session.Record[Recording, Applied] {
  {
    value: s,
    title: record_title(s),
    demo: is_example(s),
    applied: s.params,
    draft: None,
  }
}

///|
fn find_record(book : Notebook, target : Recording) -> Int32 {
  for i in 0..<book.records.length() {
    if @r.same(book.records[i].value, target) {
      return i
    }
  }
  -1
}

///|
fn records_from(
  files : FixedArray[Recording],
  params : FixedArray[Applied],
  active : Int32,
  demos : FixedArray[Recording],
) -> Notebook {
  let entries : Array[@session.Record[Recording, Applied]] = []
  for i in 0..<files.length() {
    entries.push({ ..entry(files[i]), applied: params[i], })
  }
  for d in demos {
    if !entries.iter().any(fn(item) { item.demo && item.value.name == d.name }) {
      entries.push(entry(d))
    }
  }
  @session.Book::new(FixedArray::from_array(entries[:]), active).unwrap()
}

///|
pub(all) struct RecordGroup {
  sources : FixedArray[Recording]
  active : Int32
}

///|
pub(all) struct RecordSession {
  data : FixedArray[Recording]
  records : FixedArray[Recording]
  src : Recording
  config : Applied
  draft : Applied?
  dirty : Int32
  pick : (Recording) -> Unit
  apply : (Applied) -> Unit
  edit : (Applied?) -> Unit
  rename : (Recording, Recording) -> Unit
  add : (Recording, Recording?) -> Recording?
  remove : (Recording?) -> RecordGroup
  snapshot : (Bool, Bool, (Recording, Applied, Bool) -> Recording) -> RecordGroup
  restore : (FixedArray[Recording], FixedArray[Applied], Int32) -> Recording
}

///|
fn use_records(demos : FixedArray[Recording]) -> RecordSession {
  let (book, set) = @r.use_initial(fn() { records_from([], [], 0, demos) })
  let current = book.records[book.selected]
  let data = @r.memo(book, fn() {
    FixedArray::makei(book.records.length(), fn(i) { book.records[i].value })
  })
  let records = @r.memo(book, fn() {
    let users : Array[Recording] = []
    for record in book.records {
      if !record.demo {
        users.push(record.value)
      }
    }
    FixedArray::from_array(users[:])
  })
  fn pick(s : Recording) -> Unit {
    set(book.select(find_record(book, s)))
  }
  fn edit(draft : Applied?) -> Unit {
    if draft is Some(p) &&
      serialize_params(p) != serialize_params(current.applied) {
      set(book.edit(Some(p)))
    } else if current.draft is Some(_) {
      set(book.edit(None))
    }
  }
  fn apply(p : Applied) -> Unit {
    set(book.apply(p))
  }
  fn rename(s : Recording, next : Recording) -> Unit {
    let i = find_record(book, s)
    if i >= 0 {
      set(
        book.update(i, {
          ..book.records[i],
          value: next,
          title: record_title(next),
        }),
      )
    }
  }
  fn add(s : Recording, replace : Recording?) -> Recording? {
    let at = match replace {
      None => -1
      Some(item) => find_record(book, item)
    }
    guard book.insert(entry(s), find_record(book, s), at, named_record)
      is Some(next) else {
      return None
    }
    set(next)
    Some(next.records[0].value)
  }
  fn remove(s : Recording?) -> RecordGroup {
    let next = match s {
      None => book.remove(-1)
      Some(value) => {
        let i = find_record(book, value)
        if i < 0 {
          book
        } else {
          book.remove(i)
        }
      }
    }
    set(next)
    let sources = FixedArray::makei(next.records.length(), fn(i) {
      next.records[i].value
    })
    { sources, active: next.selected, }
  }
  fn snapshot(
    template : Bool,
    compact : Bool,
    save : (Recording, Applied, Bool) -> Recording,
  ) -> RecordGroup {
    let selection = book.snapshot(template, compact)
    let sources = FixedArray::makei(selection.records.length(), fn(i) {
      let item = selection.records[i]
      let changed = serialize_params(item.applied) !=
        serialize_params(item.value.params)
      save(item.value, item.applied, changed)
    })
    { sources, active: selection.active, }
  }
  fn restore(
    files : FixedArray[Recording],
    parameters : FixedArray[Applied],
    active : Int32,
  ) -> Recording {
    let next = records_from(files, parameters, active, demos)
    set(next)
    next.records[active].value
  }
  {
    data,
    records,
    src: current.value,
    config: current.applied,
    draft: current.draft,
    dirty: book.uncommitted(),
    pick,
    edit,
    apply,
    rename,
    add,
    remove,
    snapshot,
    restore,
  }
}

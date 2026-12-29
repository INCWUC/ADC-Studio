///|
priv struct Cohort[K, T] {
  design : K
  rows : FixedArray[T]
}

///|
priv struct Trials[T] {
  values : FixedArray[T]
  busy : Bool
  start : (Int32, (Int32) -> T) -> Unit
  cancel : () -> Unit
}

///|
/// Yield the UI thread between batches. Cancelling retains the completed
/// prefix. Changing the circuit invalidates every result and pending tick.
fn[K, T] use_trials(design : K) -> Trials[T] {
  let initial : FixedArray[T] = []
  let blank : Cohort[K, T] = { design, rows: initial, }
  let (cohort, save) = @r.use_state(blank)
  let values = if @r.same(cohort.design, design) {
    cohort.rows
  } else {
    initial
  }
  let (busy, wait_for) = @r.use_state(false)
  let cancel_pending = @r.use_ref(fn() { () })
  fn cancel() -> Unit {
    (cancel_pending.current)()
    wait_for(false)
  }
  @r.effect_on([@r.dep(design)], fn() {
    cancel()
    save(blank)
    fn() { (cancel_pending.current)() }
  })
  fn start(n : Int32, next : (Int32) -> T) -> Unit {
    cancel()
    wait_for(true)
    let rows : Array[T] = []
    fn tick() -> Unit {
      let begin = @r.now_ms()
      while rows.length() < n {
        rows.push(next(rows.length()))
        if @r.now_ms() - begin >= 20.0 {
          break
        }
      }
      save({ design, rows: FixedArray::from_array(rows[:]), })
      if rows.length() < n {
        cancel_pending.current = @r.after(0, tick)
      } else {
        wait_for(false)
      }
    }
    cancel_pending.current = @r.after(0, tick)
  }
  { values, busy, start, cancel, }
}

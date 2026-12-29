///|
#export_name("delayCount")
pub fn count(o : @bench.Scan) -> Int32 {
  @bench.delay_count(o)
}

///|
#export_name("choosePlateau")
pub fn choose(
  rows : FixedArray[@bench.DelayRow],
  tolerance : Double,
  digital : Bool,
) -> @bench.Plateau? {
  @bench.plateau(rows, tolerance, digital)
}

///|
#export_name("scanDelays")
pub fn scan(
  o : @bench.Scan,
  digital : Bool,
  read : (Int32, Double) -> @bench.Trial,
  progress : (Int32) -> Unit,
) -> FixedArray[@bench.DelayRow] {
  @bench.sweep(o, digital, read, progress)
}

///|
#export_name("grade")
pub fn grade(
  v : @bench.Limits,
  clip : Int32,
  unstable : Bool,
  limits : @bench.Limits,
) -> String {
  @bench.grade(v, clip, unstable, limits)
}

///|
#export_name("statistics")
pub fn stats(x : FixedArray[Double]) -> @bench.BatchStats {
  @bench.statistics(x)
}

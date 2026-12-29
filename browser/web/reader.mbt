///|
extern "js" fn invalid_wave(message : String) -> @wave.Wave =
  #| (message) => { throw new Error(message) }

///|
pub(all) struct LineReader {
  push : (String) -> String
  finish : () -> @wave.Wave
}

///|
#export_name("waveReader")
pub fn reader(format : String) -> LineReader {
  let parser = @wave.Reader::new(format)
  fn push(line : String) -> String {
    try {
      parser.push(line)
      ""
    } catch {
      @wave.Invalid(message) => message
    }
  }
  fn finish() -> @wave.Wave {
    parser.finish() catch {
      @wave.Invalid(message) => invalid_wave(message)
    }
  }
  { push, finish, }
}

///|
#export_name("parseWave")
pub fn parse(text : String, format : String) -> @wave.Wave {
  @wave.parse(text, format) catch {
    @wave.Invalid(message) => invalid_wave(message)
  }
}

///|
#export_name("timeUnit")
pub fn time_unit(s : String) -> Double {
  @wave.time_unit(s).unwrap_or(0.0)
}

///|
#export_name("isTime")
pub fn is_time(s : String) -> Bool {
  @wave.is_time(s)
}

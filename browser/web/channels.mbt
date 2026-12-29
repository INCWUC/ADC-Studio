///|
#export_name("recommendChannels")
pub fn recommend(cols : FixedArray[@wave.ChannelHint]) -> @wave.Recommendation? {
  @wave.recommend(cols)
}

///|
#export_name("indexedBits")
pub fn indexed_bits(
  time : FixedArray[Bool],
  start : Int32,
  bits : Int32,
) -> FixedArray[Int32] {
  @wave.indexed_bits(time, start, bits)
}

///|
#export_name("channelIds")
pub fn channel_ids(
  mode : String,
  index : Int32,
  minus : Int32,
  msb : Bool,
  mapping : FixedArray[Int32],
) -> FixedArray[Int32] {
  @wave.channel_ids(mode, index, minus, msb, mapping)
}

///|
#export_name("clockScore")
pub fn clock_score(name : String) -> Int32 {
  @wave.clock_score(name)
}

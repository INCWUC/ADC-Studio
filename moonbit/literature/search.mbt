///|
/// Correct one reviewed duplicate DOI only when the session, author,
/// source DOI and complete title match. The original Survey is immutable.
pub fn publication_doi(
  venue : String,
  year : Int32,
  id : String,
  doi : String,
  authors : String,
  title : String,
) -> String {
  if venue == "ISSCC" &&
    year == 2023 &&
    id == "10.7" &&
    doi.to_lower() == "10.1109/isscc42615.2023.10067687" &&
    authors.has_prefix("Yanbo Zhang,") &&
    title.to_lower() ==
    "a single-channel 70db-sndr 100mhz-bw 4th-order noise-shaping pipeline sar adc with residue amplifier error shaping" {
    "10.1109/isscc42615.2023.10067689"
  } else {
    doi
  }
}

///|
/// A paper may have multiple reported operating points. A title alone
/// must never join a conference version and a journal extension.
pub fn link_points(
  survey : FixedArray[String],
  papers : FixedArray[String],
) -> FixedArray[FixedArray[Int32]] {
  let positions : Map[String, Array[Int32]] = Map([])
  for i in 0..<survey.length() {
    let key = survey[i].trim().to_lower().to_owned()
    if key != "" {
      positions.get_or_init(key, fn() { [] }).push(i)
    }
  }
  FixedArray::makei(papers.length(), fn(i) {
    match positions.get(papers[i].to_lower()) {
      Some(items) => FixedArray::from_array(items[:])
      None => []
    }
  })
}

///|
fn word_char(text : String, i : Int32) -> Bool {
  if i < 0 || i >= text.length() {
    return false
  }
  let n = text[i].to_int()
  (n >= 48 && n <= 57) ||
  (n >= 97 && n <= 122) ||
  (n >= 65 && n <= 90) ||
  n == 95
}

///|
fn whole(text : String, start : Int32, stop : Int32) -> Bool {
  !word_char(text, start - 1) && !word_char(text, stop)
}

///|
fn matches_word(text : String, token : String) -> Bool {
  let mut at = 0
  while text[at:].find(token[:]) is Some(i) {
    let start = at + i
    if whole(text, start, start + token.length()) {
      return true
    }
    at = start + 1
  }
  false
}

///|
/// The browser host supplies NFKC-normalized, lower-case Unicode. Normalize alternate
/// dashes and space-separated ADC terms into a stable vocabulary.
fn punctuation(text : String) -> String {
  let out = StringBuilder()
  let mut pending = false
  for c in text.to_lower() {
    if c.is_whitespace() || c == '\uFEFF' {
      pending = true
      continue
    }
    if pending {
      out.write_char(' ')
      pending = false
    }
    match c {
      '‐' | '‑' | '‒' | '–' | '—' | '−' => out.write_char('-')
      'µ' => out.write_char('μ')
      _ => out.write_char(c)
    }
  }
  out.to_string().trim().to_owned()
}

///|
fn skip(s : String, i : Int32, dash : Bool) -> Int32 {
  let mut p = i
  while p < s.length() && (s[p].to_int() == 32 || (dash && s[p].to_int() == 45)) {
    p += 1
  }
  p
}

///|
/// Return the first offset after a multi-term name, if present.
fn phrase(s : String, i : Int32, parts : Array[String], dash : Bool) -> Int32? {
  let mut p = i
  for term in parts {
    p = skip(s, p, dash)
    if !s[p:].has_prefix(term[:]) {
      return None
    }
    p += term.length()
  }
  Some(p)
}

///|
fn canonical_at(s : String, i : Int32) -> (String, Int32)? {
  let rest = s[i:]
  match s[i].to_int() {
    100 =>
      if rest.has_prefix("doi") {
        let end = skip(s, i + 3, false)
        if end < s.length() &&
          (s[end].to_int() == 58 || s[end].to_int() == 65306) {
          return Some(("", skip(s, end + 1, false)))
        }
      }
    116 =>
      if rest.has_prefix("tcas") {
        let end = skip(s, i + 4, true)
        for part in ["ii", "2", "i", "1"] {
          let stop = end + part.length()
          if s[end:].has_prefix(part[:]) && !word_char(s, stop) {
            return Some(
              (
                if part == "ii" || part == "2" {
                  "tcas2"
                } else {
                  "tcas1"
                },
                stop,
              ),
            )
          }
        }
      }
    111 =>
      if rest.has_prefix("oj") && phrase(s, i + 2, ["sscs"], true) is Some(end) {
        return Some(("ojsscs", end))
      }
    110 => {
      if rest.has_prefix("ns") &&
        !word_char(s, i - 1) &&
        phrase(s, i + 2, ["sar"], true) is Some(end) &&
        !word_char(s, end) {
        return Some(("ns-sar", end))
      }
      if rest.has_prefix("noise") {
        let end = skip(s, i + 5, true)
        for tail in ["shaped", "shaping"] {
          if s[end:].has_prefix(tail[:]) {
            return Some(("noise-shaping", end + tail.length()))
          }
        }
      }
    }
    101 =>
      if rest.has_prefix("error") &&
        phrase(s, i + 5, ["feedback"], true) is Some(end) {
        return Some(("error-feedback", end))
      }
    107 =>
      if phrase(s, i + 1, ["t", "/", "c"], false) is Some(end) {
        return Some(("kt/c", end))
      }
    _ => ()
  }
  None
}

///|
pub fn normalize(text : String) -> String {
  let s = punctuation(text)
    .replace_all(old="https://doi.org/", new="")
    .replace_all(old="http://doi.org/", new="")
    .replace_all(old="https://dx.doi.org/", new="")
    .replace_all(old="http://dx.doi.org/", new="")
  let out = StringBuilder()
  let mut start = 0
  let mut i = 0
  while i < s.length() {
    let code = s[i].to_int()
    if code is (100 | 116 | 111 | 110 | 101 | 107) &&
      canonical_at(s, i) is Some((value, end)) {
      out.write_view(s[start:i])
      out.write_string(value)
      start = end
      i = end
    } else {
      i += 1
    }
  }
  out.write_view(s[start:])
  out.to_string().trim().to_owned()
}

///|
fn pair(s : String, first : String, second : String) -> Bool {
  let mut cursor = 0
  while s[cursor:].find(first[:]) is Some(p) {
    let start = cursor + p
    if s[skip(s, start + first.length(), true):].has_prefix(second[:]) {
      return true
    }
    cursor = start + first.length()
  }
  false
}

///|
/// Keep the distance cap in UTF-16 units as in the v0.8 browser search.
/// A mention elsewhere in a long abstract should not classify a topology.
fn shaped_sar(s : String) -> Bool {
  if matches_word(s, "ns-sar") {
    return true
  }
  let mut cursor = 0
  while s[cursor:].find("noise-shaping") is Some(p) {
    let at = cursor + p
    let end = at + 13
    let limit = Int32::min(s.length() - 3, end + 24)
    for j in Int32::max(0, at - 27)..<=limit {
      if (j + 3 <= at || j >= end) &&
        s[j].to_int() == 115 &&
        s[j:].has_prefix("sar") &&
        whole(s, j, j + 3) {
        return true
      }
    }
    cursor = end
  }
  false
}

///|
/// Expand common terms once at indexing time; combining search terms is
/// then a small conjunction of literal and whole-acronym predicates.
pub fn index_text(text : String) -> String {
  let raw = normalize(text)
  let parts = [raw]
  fn word(s : String) -> Bool {
    matches_word(raw, s)
  }
  let separate = raw.replace_all(old="-", new=" ")
  if shaped_sar(raw) {
    parts.push("ns-sar 噪声整形 逐次逼近")
  }
  if word("ef") ||
    raw.contains("error-feedback") ||
    raw.contains("误差反馈") ||
    raw.contains("误差回授") {
    parts.push("ef error-feedback 误差反馈 误差回授")
  }
  if word("ciff") || pair(raw, "cascade of integrators with feed", "forward") {
    parts.push("ciff 积分器级联前馈")
  }
  if word("mes") ||
    separate.contains("mismatch shaping") ||
    separate.contains("mismatch error shaping") ||
    raw.contains("失配整形") ||
    raw.contains("失配误差整形") {
    parts.push("mes 失配整形 失配误差整形 mismatch shaping")
  }
  if word("dem") ||
    raw.contains("dynamic element matching") ||
    raw.contains("动态元件匹配") {
    parts.push("dem 动态元件匹配")
  }
  if raw.contains("passive") || raw.contains("无源") {
    parts.push("passive 无源")
  }
  if word("active") || raw.contains("有源") {
    parts.push("active 有源")
  }
  if raw.contains("pipelin") || raw.contains("流水") {
    parts.push("pipeline 流水线")
  }
  if pair(raw, "time", "interleav") ||
    word("ti") ||
    raw.contains("时间交织") ||
    raw.contains("时间交错") {
    parts.push("ti time-interleaved 时间交织 时间交错")
  }
  if pair(raw, "continuous", "time") ||
    word("ct") ||
    raw.contains("连续时间") {
    parts.push("ct continuous-time 连续时间")
  }
  if pair(raw, "band", "pass") || raw.contains("带通") {
    parts.push("bandpass 带通")
  }
  if raw.contains("kt/c") || raw.contains("采样热噪声") {
    parts.push("kt/c 采样热噪声")
  }
  if raw.contains("dynamic amplifi") || raw.contains("动态放大") {
    parts.push("dynamic amplifier 动态放大")
  }
  if raw.contains("mismatch") || raw.contains("失配") {
    parts.push("mismatch 失配")
  }
  if raw.contains("calibrat") || raw.contains("校准") {
    parts.push("calibration 校准")
  }
  if raw.contains("incremental") || raw.contains("增量") {
    parts.push("incremental 增量")
  }
  if raw.contains("oversampl") || raw.contains("过采样") {
    parts.push("oversampling 过采样")
  }
  if pair(raw, "delta", "sigma") ||
    pair(raw, "sigma", "delta") ||
    raw.contains("δσ") ||
    raw.contains("σδ") {
    parts.push("δσ σδ delta-sigma sigma-delta deltasigma sigmadelta")
  }
  parts.iter().join(" ")
}

///|
fn acronym(s : String) -> Bool {
  match s {
    "ef"
    | "ti"
    | "ct"
    | "dt"
    | "dr"
    | "dem"
    | "mes"
    | "sar"
    | "ss"
    | "ciff"
    | "crff"
    | "fir"
    | "iir"
    | "dwa"
    | "vco"
    | "fia"
    | "ntf"
    | "osr"
    | "tcas1"
    | "tcas2"
    | "jssc"
    | "isscc"
    | "vlsi"
    | "mash"
    | "vga" => true
    _ => false
  }
}

///|
pub fn matcher(query : String) -> (String) -> Bool {
  let terms = normalize(query)
    .split(" ")
    .filter(fn(t) { t.length() > 0 })
    .map(fn(t) {
      let token = t.to_owned()
      (token, acronym(token))
    })
    .to_array()
  fn(text) {
    for pair in terms {
      let (token, strict) = pair
      if strict {
        if !matches_word(text, token) {
          return false
        }
      } else if !text.contains(token[:]) {
        return false
      }
    }
    true
  }
}

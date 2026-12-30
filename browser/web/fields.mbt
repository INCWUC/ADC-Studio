///|
/// Project files are decoded by the host JSON reader. Do not coerce
/// strings to numbers or mix a missing key with an explicit null.
#external
pub type Field

///|
extern "js" fn Field::get(v : Field, key : String) -> Field =
  #| (v,k)=>v!=null&&Object.hasOwn(v,k)?v[k]:undefined

///|
extern "js" fn Field::kind(v : Field) -> String =
  #| v=>v===null?'null':Array.isArray(v)?'array':typeof v

///|
extern "js" fn Field::number(v : Field) -> Double =
  #| v=>typeof v==='number'?v:NaN

///|
extern "js" fn Field::string(v : Field) -> String =
  #| v=>typeof v==='string'?v:''

///|
extern "js" fn Field::array(v : Field) -> FixedArray[Field]? =
  #| v=>Array.isArray(v)?v:undefined

///|
fn Field::missing(v : Field) -> Bool {
  v.kind() == "undefined"
}

///|
fn Field::optional(v : Field, kind : String) -> Bool {
  v.missing() || v.kind() == kind
}

///|
fn Field::integer(v : Field) -> Bool {
  let n = v.number()
  n.is_finite() && n.floor() == n
}

///|
fn Field::finite(v : Field, names : FixedArray[String]) -> Bool {
  for key in names {
    if !v.get(key).number().is_finite() {
      return false
    }
  }
  true
}

///|
fn Field::integers(v : Field, names : FixedArray[String]) -> Bool {
  for key in names {
    if !v.get(key).integer() {
      return false
    }
  }
  true
}

///|
fn Field::strings(v : Field) -> Bool {
  guard v.array() is Some(values) else { return false }
  values.iter().all(fn(item) { item.kind() == "string" })
}

///|
fn Field::any_of(v : Field, names : FixedArray[String]) -> Bool {
  let s = v.string()
  names.iter().any(fn(k) { s == k })
}

///|
fn Field::choice(v : Field, key : String, names : FixedArray[String]) -> Bool {
  let field = v.get(key)
  field.missing() || field.any_of(names)
}

///|
fn Field::value_in(
  v : Field,
  key : String,
  values : FixedArray[Double],
) -> Bool {
  let item = v.get(key)
  item.missing() || values.iter().any(fn(x) { item.number() == x })
}

///|
fn Field::within(
  v : Field,
  key : String,
  min : Double,
  max : Double,
  integer~ : Bool = false,
) -> Bool {
  let item = v.get(key)
  if item.missing() {
    return true
  }
  let value = item.number()
  value.is_finite() &&
  value >= min &&
  value <= max &&
  (!integer || value.floor() == value)
}

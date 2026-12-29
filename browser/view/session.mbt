///|
/// Retain browser-owned objects by identity. In particular, File references
/// and typed arrays should not be duplicated or serialized on navigation.
let workspace : @session.Workspace[@r.Opaque] = @session.Workspace::new()

///|
extern "js" fn has_key(obj : @r.Props, key : String) -> Bool =
  #| (obj,key) => Object.hasOwn(obj,key)

///|
extern "js" fn value_at(obj : @r.Props, key : String) -> @r.Opaque =
  #| (obj,key) => obj[key]

///|
#export_name("projectKeys")
pub fn project_keys(template : Bool) -> FixedArray[String] {
  @session.project_keys(template)
}

///|
#export_name("loadTools")
pub fn load_tools(snapshot : @r.Props) -> Unit {
  workspace.load(fn(k) { has_key(snapshot, k) }, fn(k) { value_at(snapshot, k) })
}

///|
#export_name("savedTools")
pub fn saved_tools(template : Bool) -> @r.Props {
  let out = attrs()
  workspace.save(template, fn(k, v) { ignore(out.set(k, v)) })
  out
}

///|
#export_name("prepareTool")
pub fn prepare_tool(
  key : String,
  init : () -> @r.Opaque,
  change : (@r.Opaque) -> @r.Opaque,
) -> Unit {
  workspace.prepare(key, init, change)
}

///|
#export_name("toolState")
pub fn tool_state(key : String, initial : () -> @r.Opaque) -> @r.State {
  let state = @r.lazy_state(fn() { workspace.read(key, initial) })
  @r.persist(key, state.value, fn() { workspace.write(key, state.value) })
  state
}

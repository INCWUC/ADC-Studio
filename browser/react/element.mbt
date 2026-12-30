///|
/// React values never cross into the measurement packages. A Node may also
/// be a primitive string or null, both accepted by the renderer.
#external
pub type Node

///|
#external
pub type Props

///|
#external
pub type Event

///|
pub extern "js" fn props() -> Props =
  #| () => ({})

///|
#external
pub type Opaque

///|
/// Only for values passed unchanged to React properties and hooks.
fn[T] pack(value : T) -> Opaque = "%identity"

///|
fn[T] unpack(value : Opaque) -> T = "%identity"

///|
#inline
pub fn[T] Props::set(self : Props, key : String, value : T) -> Props {
  assign(self, key, pack(value))
}

///|
extern "js" fn assign(p : Props, k : String, v : Opaque) -> Props =
  #| (props,key,value) => { props[key] = value; return props }

///|
pub extern "js" fn text(value : String) -> Node =
  #| value => value

///|
pub extern "js" fn empty() -> Node =
  #| () => null

///|
pub extern "js" fn element(
  name : String,
  props : Props,
  children : FixedArray[Node],
) -> Node =
  #| (name,props,children) => ADCReact.createElement(name,props,...children)

///|
pub extern "js" fn fragment(children : FixedArray[Node]) -> Node =
  #| children => ADCReact.createElement(ADCReact.Fragment,null,...children)

///|
pub extern "js" fn component(
  name : String,
  props : Props,
  children : FixedArray[Node],
) -> Node =
  #| (name,props,children) => ADCReact.createElement(ADCIcons[name],props,...children)

///|
pub fn[T] use_state(initial : T) -> (T, (T) -> Unit) {
  let result = state(pack(initial))
  (unpack(result.value), fn(next) { (result.set)(pack(next)) })
}

///|
pub(all) struct State {
  value : Opaque
  set : (Opaque) -> Unit
}

///|
extern "js" fn state(initial : Opaque) -> State =
  #| initial => { const [value,set] = ADCReact.useState(initial); return {value,set} }

///|
pub extern "js" fn lazy_state(initial : () -> Opaque) -> State =
  #| initial => { const [value,set] = ADCReact.useState(initial); return {value,set} }

///|
pub extern "js" fn persist(
  key : String,
  value : Opaque,
  update : () -> Unit,
) -> Unit =
  #| (key,value,update) => ADCReact.useEffect(()=>{ update() },[key,value])

///|
/// Pass an actual component function to React. Each call receives its
/// own hook scope even in lists or conditional branches.
extern "js" fn child(render : Opaque, properties : Opaque) -> Node =
  #| (component,props)=>ADCReact.createElement(component,props)

///|
pub fn[T] render(component : (T) -> Node, properties : T) -> Node {
  child(pack(component), pack(properties))
}

///|
pub fn[T] persisted(
  key : String,
  initial : T,
  lookup : (String, () -> Opaque) -> State,
) -> (T, (T) -> Unit) {
  let state = lookup(key, fn() { pack(initial) })
  (unpack(state.value), fn(v) { (state.set)(pack(v)) })
}

///|
pub extern "js" fn save_text(
  name : String,
  content : String,
  mime : String,
) -> Unit =
  #| (name,content,mime) => ADCSave(name,content,mime)

///|
extern "js" fn memo_value(dep : Opaque, compute : () -> Opaque) -> Opaque =
  #| (dep,compute) => ADCReact.useMemo(compute,[dep])

///|
/// Recalculate only when the immutable input changes. The value can be
/// a large analysis record, which must not be copied to cross the hook.
pub fn[K, T] memo(dependency : K, compute : () -> T) -> T {
  unpack(memo_value(pack(dependency), fn() { pack(compute()) }))
}

///|
extern "js" fn same_object(x : Opaque, y : Opaque) -> Bool =
  #| (a,b)=>Object.is(a,b)

///|
pub fn[T] same(a : T, b : T) -> Bool {
  same_object(pack(a), pack(b))
}

///|
/// A dependency is passed back to React solely for Object.is comparisons.
pub fn[T] dep(value : T) -> Opaque {
  pack(value)
}

///|
extern "js" fn compute_if_changed(
  keys : FixedArray[Opaque],
  compute : () -> Opaque,
) -> Opaque =
  #| (keys,compute)=>ADCReact.useMemo(compute,keys)

///|
pub fn[T] memo_all(keys : FixedArray[Opaque], compute : () -> T) -> T {
  unpack(compute_if_changed(keys, fn() { pack(compute()) }))
}

///|
pub extern "js" fn Element::parent_fullscreen(
  self : Element,
  failed : () -> Unit,
) -> Unit =
  #| (el,failed) => {
  #|   const parent=el?.parentElement
  #|   if(parent?.requestFullscreen) parent.requestFullscreen().catch(failed)
  #|   else failed()
  #| }

///|
pub extern "js" fn effect_on(
  keys : FixedArray[Opaque],
  action : () -> () -> Unit,
) -> Unit =
  #| (keys,action)=>ADCReact.useEffect(action,keys)

///|
pub extern "js" fn Props::unset(self : Props, key : String) -> Props =
  #| (props,key)=>{props[key]=undefined;return props}

///|
extern "js" fn copy_object(value : Opaque) -> Props =
  #| value=>({...value})

///|
/// Shallow record copies preserve File and typed-array identity.
pub fn[T] copy_fields(value : T) -> Props {
  copy_object(pack(value))
}

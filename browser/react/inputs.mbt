///|
pub extern "js" fn Event::value(self : Event) -> String =
  #| e => e.currentTarget.value

///|
pub extern "js" fn Event::key(self : Event) -> String =
  #| e => e.key

///|
pub extern "js" fn Event::blur(self : Event) -> Unit =
  #| e => e.currentTarget.blur()

///|
pub extern "js" fn Event::prevent_default(self : Event) -> Unit =
  #| e => e.preventDefault()

///|
pub extern "js" fn Event::stop(self : Event) -> Unit =
  #| e => e.stopPropagation()

///|
/// Host refs are stable across renders; mutating one must never schedule
/// a paint. The type stays fixed for the lifetime of this hook.
pub(all) struct Ref[T] {
  mut current : T
}

///|
extern "js" fn make_ref(value : Opaque) -> Opaque =
  #| value => ADCReact.useRef(value)

///|
pub fn[T] use_ref(value : T) -> Ref[T] {
  unpack(make_ref(pack(value)))
}

///|
extern "js" fn on_value(value : Opaque, callback : () -> Unit) -> Unit =
  #| (value,callback) => ADCReact.useLayoutEffect(()=>{ callback() },[value])

///|
pub fn[T] sync(value : T, callback : () -> Unit) -> Unit {
  on_value(pack(value), callback)
}

///|
pub extern "js" fn copy_text(content : String, done : (Bool) -> Unit) -> Unit =
  #| (text,done) => {
  #|   Promise.resolve().then(()=>navigator.clipboard.writeText(text))
  #|     .then(()=>done(true),()=>done(false))
  #| }

///|
/// Use a stable key for teardown before replacing a timer or subscription.
pub extern "js" fn effect(key : String, setup : () -> () -> Unit) -> Unit =
  #| (key,setup) => ADCReact.useEffect(setup,[key])

///|
pub extern "js" fn after(ms : Int32, task : () -> Unit) -> () -> Unit =
  #| (ms,task) => { const id=setTimeout(task,ms); return ()=>clearTimeout(id) }

///|
pub extern "js" fn now_ms() -> Double =
  #| () => performance.now()

///|
/// User preferences must be optional on file:// and in private contexts.
pub extern "js" fn pref(name : String) -> String? =
  #| key => { try {return localStorage.getItem(key) ?? undefined} catch {return undefined} }

///|
pub extern "js" fn store_pref(name : String, value : String) -> Unit =
  #| (key,value) => {try{localStorage.setItem(key,value)}catch{}}

///|
pub extern "js" fn apply_theme(mode : String, chrome : String) -> Unit =
  #| (mode,color) => {
  #|   document.documentElement.dataset.theme=mode
  #|   document.querySelector('meta[name="theme-color"]')?.setAttribute('content',color)
  #| }

///|
pub extern "js" fn matches(query : String) -> Bool =
  #| query=>matchMedia(query).matches

///|
pub extern "js" fn watch_media(
  query : String,
  change : (Bool) -> Unit,
) -> () -> Unit =
  #| (query,change)=>{
  #|   const media=matchMedia(query)
  #|   const listener=()=>change(media.matches)
  #|   listener()
  #|   media.addEventListener('change',listener)
  #|   return ()=>media.removeEventListener('change',listener)
  #| }

///|
pub extern "js" fn Event::is_composing(self : Event) -> Bool =
  #| e=>!!(e.nativeEvent?.isComposing || e.isComposing)

///|
pub extern "js" fn Event::targets(self : Event, node : Element) -> Bool =
  #| (e,node)=>e.target===node

///|
pub extern "js" fn Element::focus(self : Element) -> Unit =
  #| node=>node?.focus()

///|
pub extern "js" fn reveal(id : String) -> Unit =
  #| id=>document.getElementById(id)?.scrollIntoView({block:'nearest'})

///|
pub extern "js" fn icon_url() -> String =
  #| ()=>document.querySelector('link[rel=icon]')?.href ?? ''

///|
pub extern "js" fn glyph(component : Opaque) -> Node =
  #| component=>ADCReact.createElement(component)

///|
pub fn[T] use_initial(init : () -> T) -> (T, (T) -> Unit) {
  let result = lazy_state(fn() { pack(init()) })
  (unpack(result.value), fn(x) { (result.set)(pack(x)) })
}

///|
pub extern "js" fn hash_route() -> String =
  #| ()=>location.hash.slice(1)

///|
pub extern "js" fn navigate(id : String) -> Unit =
  #| id=>{location.hash=id}

///|
pub extern "js" fn document_title(value : String) -> Unit =
  #| value=>{document.title=value}

///|
pub extern "js" fn top() -> Unit =
  #| ()=>window.scrollTo(0,0)

///|
pub extern "js" fn reveal_current(selector : String) -> Unit =
  #| a=>document.querySelector(a)?.scrollIntoView({block:'nearest'})

///|
pub extern "js" fn temporary_focus(
  target : String,
  previous : String,
) -> () -> Unit =
  #| (target,previous)=>{
  #|   const old=document.querySelector(previous)
  #|   document.querySelector(target)?.focus({preventScroll:true})
  #|   return ()=>old?.focus({preventScroll:true})
  #| }

///|
pub extern "js" fn present(selector : String) -> Bool =
  #| selector=>!!document.querySelector(selector)

///|
pub extern "js" fn Event::modified(self : Event) -> Bool =
  #| e=>e.ctrlKey||e.metaKey

///|
pub extern "js" fn Event::target_tag(self : Event) -> String =
  #| e=>e.target?.tagName||''

///|
pub extern "js" fn Event::drag_files(self : Event) -> Bool =
  #| e=>e.dataTransfer.types.includes('Files')

///|
pub extern "js" fn Event::drop_list(self : Event) -> FixedArray[File] =
  #| e=>Array.from(e.dataTransfer.files)

///|
pub extern "js" fn Event::scroll_offset(
  self : Event,
  var_name : String,
) -> Unit =
  #| (e,name)=>e.currentTarget.style.setProperty(name,-e.currentTarget.scrollTop+'px')

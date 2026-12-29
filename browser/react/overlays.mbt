///|
#external
pub type Element

///|
pub(all) struct Rect {
  left : Double
  top : Double
  width : Double
  height : Double
}

///|
pub extern "js" fn Event::box(self : Event) -> Rect =
  #| event => event.currentTarget.getBoundingClientRect()

///|
pub extern "js" fn Event::surface(self : Event) -> Bool =
  #| event => event.target===event.currentTarget

///|
pub extern "js" fn Event::element(self : Event) -> Element =
  #| event => event.currentTarget

///|
pub extern "js" fn Element::contains(self : Element, event : Event) -> Bool =
  #| (node,e) => !!node?.contains(e.target)

///|
pub extern "js" fn Element::closest_attr(
  self : Element,
  scope : String,
  attribute : String,
) -> String =
  #| (node,scope,attr) => node.closest(scope)?.querySelector('['+attr+']')?.getAttribute(attr) ?? ''

///|
pub extern "js" fn width() -> Double =
  #| () => window.innerWidth

///|
pub extern "js" fn height() -> Double =
  #| () => window.innerHeight

///|
pub extern "js" fn mount(effect : () -> () -> Unit) -> Unit =
  #| effect => ADCReact.useLayoutEffect(effect,[])

///|
pub extern "js" fn active(open : Bool, effect : () -> () -> Unit) -> Unit =
  #| (open,effect) => ADCReact.useEffect(()=>open?effect():undefined,[open])

///|
pub extern "js" fn listen(
  doc : Bool,
  kind : String,
  task : (Event) -> Unit,
  capture : Bool,
) -> () -> Unit =
  #| (doc,kind,task,capture) => {
  #|   const target=doc?document:window
  #|   target.addEventListener(kind,task,capture)
  #|   return ()=>target.removeEventListener(kind,task,capture)
  #| }

///|
pub extern "js" fn element_ref() -> Ref[Element] =
  #| () => ADCReact.useRef(null)

///|
pub extern "js" fn Element::show_modal(self : Element) -> Unit =
  #| node => node.showModal()

///|
pub extern "js" fn Element::close(self : Element) -> Unit =
  #| node => node.close()

///|
pub extern "js" fn portal(child : Node) -> Node =
  #| child => ADCPortal(child, document.body)

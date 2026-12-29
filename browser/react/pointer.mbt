///|
pub extern "js" fn Event::button(self : Event) -> Int32 =
  #| e => e.button

///|
pub extern "js" fn Event::capture_pointer(self : Event) -> Unit =
  #| e => e.currentTarget.setPointerCapture(e.pointerId)

///|
pub extern "js" fn Element::center(self : Element, closest : String) -> Unit =
  #| (node,selector) => node?.closest(selector)?.scrollIntoView({block:"center",behavior:"smooth"})

///|
pub extern "js" fn freeze_scroll() -> () -> Unit =
  #| () => {
  #|   const prior=document.body.style.overflow
  #|   document.body.style.overflow='hidden'
  #|   return ()=>{document.body.style.overflow=prior}
  #| }

///|
pub(all) struct Point {
  x : Double
  y : Double
}

///|
/// Translate client coordinates through the SVG viewBox, CSS transforms,
/// display scale and any surrounding scroll containers.
pub extern "js" fn Element::local_point(self : Element, e : Event) -> Point? =
  #| (node,e) => {
  #|   const m=node?.getScreenCTM()
  #|   if (m) return new DOMPoint(e.clientX,e.clientY).matrixTransform(m.inverse())
  #| }

///|
pub extern "js" fn Element::capture(self : Element, e : Event) -> Unit =
  #| (node,e) => node?.setPointerCapture(e.pointerId)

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

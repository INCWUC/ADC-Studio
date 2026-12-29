///|
pub(all) struct Size {
  width : Double
  height : Double
}

///|
pub extern "js" fn use_id() -> String =
  #| () => ADCReact.useId()

///|
pub extern "js" fn Event::client_x(self : Event) -> Double =
  #| e => e.clientX

///|
pub extern "js" fn Event::client_y(self : Event) -> Double =
  #| e => e.clientY

///|
extern "js" fn observe(
  element : Element,
  callback : (Double, Double) -> Unit,
) -> () -> Unit =
  #| (node,cb) => {
  #|   const observer=new ResizeObserver(([item])=>cb(item.contentRect.width,item.contentRect.height))
  #|   observer.observe(node)
  #|   return ()=>observer.disconnect()
  #| }

///|
pub(all) struct Measured {
  node : Ref[Element]
  size : Size
}

///|
pub fn use_size() -> Measured {
  let node = element_ref()
  let initial : Size = { width: 0, height: 0, }
  let (size, update) = use_state(initial)
  active(true, fn() {
    observe(node.current, fn(w, h) {
      update({ width: (w + 0.5).floor(), height: (h + 0.5).floor(), })
    })
  })
  { node, size, }
}

///|
pub extern "js" fn Element::reveal_child(self : Element, index : Int32) -> Unit =
  #| (list,i) => {
  #|   const item=list?.children[i]
  #|   if(item && (item.offsetLeft<list.scrollLeft || item.offsetLeft+item.offsetWidth>list.scrollLeft+list.clientWidth))
  #|      list.scrollLeft=item.offsetLeft-(list.clientWidth-item.offsetWidth)/2
  #| }

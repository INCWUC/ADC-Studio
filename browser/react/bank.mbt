///|
pub extern "js" fn layout_on(
  keys : FixedArray[Opaque],
  task : () -> Unit,
) -> Unit =
  #| (keys,task)=>ADCReact.useLayoutEffect(()=>{task()},keys)

///|
pub extern "js" fn Element::clipped(self : Element) -> Bool =
  #| el=>el.scrollWidth>el.clientWidth+1

///|
pub extern "js" fn Element::center_button(
  self : Element,
  selector : String,
  index : Int32,
) -> Unit =
  #| (host,selector,index)=>{
  #|   const target=host.querySelectorAll(selector)[index]?.getBoundingClientRect()
  #|   if(target)host.scrollLeft+=target.left+target.width/2-host.getBoundingClientRect().left-host.clientWidth/2
  #| }

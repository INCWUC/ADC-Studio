///|
pub(all) struct RowPosition {
  header : Double
  viewport : Double
  delta : Double
  height : Double
}

///|
extern "js" fn selection_size(list : Element) -> RowPosition =
  #| el => {
  #|   const tr=el.querySelector('tr.picked')
  #|   const top=el.querySelector('thead')?.getBoundingClientRect().height ?? 0
  #|   const {height,top:y}=tr.getBoundingClientRect()
  #|   return {header:top, viewport:el.clientHeight, delta:y-el.getBoundingClientRect().top,height}
  #| }

///|
extern "js" fn first_row(
  list : Element,
  index : Int32,
  header : Double,
) -> Unit =
  #| (el,n,top) => {
  #|   const row=el.querySelectorAll('tbody tr')[n]
  #|   if(row) el.scrollTop+=row.getBoundingClientRect().top-el.getBoundingClientRect().top-top-1
  #| }

///|
extern "js" fn watch_selection(
  list : Element,
  adjust : () -> Unit,
) -> () -> Unit =
  #| (el,adjust)=>{
  #|    const selected=el?.querySelector('tr.picked')
  #|    if(!selected)return ()=>{}
  #|    const obs=new ResizeObserver(adjust)
  #|    obs.observe(selected)
  #|    adjust()
  #|    return ()=>obs.disconnect()
  #| }

///|
pub fn Element::follow_selection(self : Element, index : Int32) -> () -> Unit {
  watch_selection(self, fn() {
    let r = selection_size(self)
    if r.delta < r.header - 1.0 || r.delta + r.height > r.viewport + 1.0 {
      let previous = ((r.viewport - r.header) / Double::max(1.0, r.height) / 2.0)
        .floor()
        .to_int()
      first_row(self, Int32::max(0, index - previous), r.header)
    }
  })
}

///|
/// After inserting a reference design, ensure the chart is visible.
pub extern "js" fn Element::ensure_visible(self : Element) -> () -> Unit =
  #| el=>{
  #|   const id=requestAnimationFrame(()=>{
  #|     if(el&&el.getBoundingClientRect().bottom>innerHeight)
  #|       el.scrollIntoView({block:'nearest',behavior:'instant'})
  #|   })
  #|   return ()=>cancelAnimationFrame(id)
  #| }

///|
pub extern "js" fn Element::reveal_top(self : Element) -> Unit =
  #| el=>{if(el && el.getBoundingClientRect().top<0) el.scrollIntoView({block:'start'})}

///|
pub(all) struct ScrollInfo {
  top : Double
  visible : Double
  height : Double
  offsets : FixedArray[Double]
}

///|
pub extern "js" fn Element::sections(self : Element) -> ScrollInfo =
  #| el=>({top:el.scrollTop,visible:el.clientHeight,height:el.scrollHeight,
  #|   offsets:Array.from(el.children,child=>child.offsetTop)})

///|
pub extern "js" fn Element::jump_to(self : Element, index : Int32) -> Unit =
  #| (el,i)=>{if(el?.children[i])el.scrollTop=el.children[i].offsetTop}

///|
pub extern "js" fn Element::reveal_relative(
  self : Element,
  selector : String,
) -> Unit =
  #| (el,selector)=>el?.parentElement?.querySelector(selector)?.scrollIntoView({block:'nearest'})

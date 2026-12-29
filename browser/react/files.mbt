///|
/// File objects retain their browser identity across pending operations.
pub(all) struct File {
  name : String
  size : Double
}

///|
pub extern "js" fn Event::dropped(self : Event) -> File? =
  #| e => e.dataTransfer?.files[0]

///|
pub extern "js" fn Event::file(self : Event) -> File? =
  #| e => {const el=e.currentTarget, f=el.files?.[0]; el.value=''; return f}

///|
pub extern "js" fn Event::left_container(self : Event) -> Bool =
  #| e => !(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)

///|
pub extern "js" fn Element::click(self : Element) -> Unit =
  #| node => node?.click()

///|
pub extern "js" fn Element::scroll_to(
  self : Element,
  selector : String,
) -> Unit =
  #| (node,selector) => node?.querySelector(selector)?.scrollIntoView({block:'start'})

///|
pub extern "js" fn Element::scroll_parent(
  self : Element,
  selector : String,
) -> Unit =
  #| (node,selector) => { const el=node?.closest(selector); if(el) el.scrollTop=0 }

///|
pub extern "js" fn make_file(
  name : String,
  content : String,
  mime : String,
) -> File =
  #| (name,content,type) => new File([content],name,{type})

///|
pub extern "js" fn Event::files(self : Event) -> FixedArray[File] =
  #| event => {const input=event.currentTarget; const files=Array.from(input.files||[]); input.value="";return files}

///|
/// Give large tabular jobs a bounded working set. The Blob constructor
/// accepts the individual UTF-8 chunks without a final joined string.
pub extern "js" fn save_parts(
  name : String,
  parts : FixedArray[String],
  mime : String,
) -> Unit =
  #| (name,parts,type)=>ADCSave(name,new Blob(parts,{type}))

///|
/// Keep the existing JS drawing interchange format for the map, raster
/// canvas and print preview. Both exporters consume the same typed scene.
#external
type Graphic

///|
extern "js" fn is_path(item : Graphic) -> Bool =
  #| item => item.kind==="path"

///|
fn stroke_value(item : Graphic) -> @figure.Stroke = "%identity"

///|
fn caption_value(item : Graphic) -> @figure.Caption = "%identity"

///|
fn scene(items : FixedArray[Graphic], w : Double, h : Double) -> @figure.Scene {
  let page = @figure.Scene::new(w, h)
  for item in items {
    if is_path(item) {
      page.items.push(Line(stroke_value(item)))
    } else {
      page.items.push(Label(caption_value(item)))
    }
  }
  page
}

///|
fn coord(v : Double) -> String {
  @format.short(v, 3)
}

///|
#export_name("drawSVG")
pub fn draw_svg(
  items : FixedArray[Graphic],
  w : Double,
  h : Double,
  screen : Bool,
) -> String {
  scene(items, w, h).svg(screen, coord)
}

///|
#export_name("drawPDF")
pub fn draw_pdf(items : FixedArray[Graphic], w : Double, h : Double) -> String {
  scene(items, w, h).pdf(coord)
}

///|
#export_name("printPalette")
pub fn print_palette() -> FixedArray[String] {
  @figure.palette()
}

///|
#export_name("screenInk")
pub fn screen_ink(c : String) -> String {
  @figure.screen_color(c)
}

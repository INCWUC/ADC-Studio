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

///|
pub(all) struct Illustration {
  width : Double
  height : Double
  items : FixedArray[Graphic]
}

///|
fn path_data(item : @figure.Stroke) -> Graphic = "%identity"

///|
fn text_data(item : @figure.Caption) -> Graphic = "%identity"

///|
fn illustration(page : @figure.Scene) -> Illustration {
  let items = FixedArray::makei(page.items.length(), fn(i) {
    match page.items[i] {
      Line(p) => path_data(p)
      Label(t) => text_data(t)
    }
  })
  { width: page.width, height: page.height, items, }
}

///|
extern "js" fn invalid_preview_size(msg : String) -> Illustration =
  #| msg=>{throw Error(msg)}

///|
#export_name("printStyle")
pub fn print_style(fs : Double, osr : Double) -> @figure.Style {
  @figure.initial_style(fs, osr)
}

///|
#export_name("chartIssue")
pub fn chart_issue(fs : Double, df : Double, style : @figure.Style) -> String {
  @figure.chart_issue(fs, df, style)
}

///|
#export_name("spectrumFigure")
pub fn spectrum_figure(
  traces : FixedArray[@figure.Trace],
  style : @figure.Style,
  screen : Bool,
) -> Illustration {
  match
    @figure.spectrum(traces, style, screen, fn(v) {
      @format.decimal(@format.significant(v, 6))
    }) {
    Ok(page) => illustration(page)
    Err(msg) => invalid_preview_size(msg)
  }
}

///|
#export_name("rasterSize")
pub fn raster_size(
  width : Double,
  height : Double,
  dpi : Int32,
) -> @figure.RasterSize? {
  @figure.raster_size(width, height, dpi)
}

///|
#export_name("pngDensity")
pub fn png_density(data : Bytes, dpi : Int32) -> @figure.PngDensity? {
  @figure.png_density(data, dpi)
}

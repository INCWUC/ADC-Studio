///|
/// Geometry is measured in PostScript points. Paths retain point pairs
/// in display order. Text rotation is 90 degrees counter-clockwise.
pub(all) struct Stroke {
  kind : String
  pts : FixedArray[FixedArray[Double]]
  color : String
  weight : Double
  dash : String
}

///|
pub(all) struct Caption {
  kind : String
  x : Double
  y : Double
  text : String
  size : Double
  align : String
  color : String
  rotate : Bool
}

///|
pub(all) enum Primitive {
  Line(Stroke)
  Label(Caption)
}

///|
pub(all) struct Scene {
  width : Double
  height : Double
  items : Array[Primitive]
}

///|
pub fn Scene::new(width : Double, height : Double) -> Scene {
  { width, height, items: [], }
}

///|
pub fn Scene::path(
  self : Scene,
  points : FixedArray[FixedArray[Double]],
  color~ : String = "#141820",
  weight~ : Double = 0.45,
  dash~ : String = "",
) -> Unit {
  self.items.push(Line({ kind: "path", pts: points, color, weight, dash, }))
}

///|
pub fn Scene::text(
  self : Scene,
  x : Double,
  y : Double,
  text : String,
  size : Double,
  align~ : String = "middle",
  color~ : String = "#141820",
  rotate~ : Bool = false,
) -> Unit {
  self.items.push(
    Label({ kind: "text", x, y, text, align, size, color, rotate, }),
  )
}

///|
pub fn palette() -> FixedArray[String] {
  ["#174fa5", "#d34722", "#00856a", "#8845ad", "#b7740c", "#375e78"]
}

///|
pub fn screen_color(c : String) -> String {
  match c {
    "#174fa5" | "#3979ed" => "var(--trace-blue)"
    "#d34722" => "var(--trace-rose)"
    "#00856a" => "var(--trace-teal)"
    "#8845ad" => "var(--trace-violet)"
    "#b7740c" | "#e58716" => "var(--trace-orange)"
    "#375e78" | "#141820" | "#233654" => "var(--muted)"
    "#243852" | "#99abc6" => "var(--edge-hover)"
    "#d8dfeb" | "#c9cdd4" => "var(--grid)"
    _ => c
  }
}

///|
fn hex_digit(v : Int32) -> Int32 {
  if v >= 48 && v <= 57 {
    v - 48
  } else if v >= 97 && v <= 102 {
    v - 87
  } else if v >= 65 && v <= 70 {
    v - 55
  } else {
    -1
  }
}

///|
pub fn valid_ink(c : String) -> Bool {
  if c.length() != 7 || !c.has_prefix("#") {
    return false
  }
  for i in 1..<7 {
    if hex_digit(c[i].to_int()) < 0 {
      return false
    }
  }
  true
}

///|
fn rgb(c : String, f : (Double) -> String) -> String {
  if !valid_ink(c) {
    return "0 0 0"
  }
  fn channel(i : Int32) -> String {
    let byte = 16 * hex_digit(c[i].to_int()) + hex_digit(c[i + 1].to_int())
    f(byte.to_double() / 255.0)
  }
  channel(1) + " " + channel(3) + " " + channel(5)
}

///|
/// CSS variable names are used only in the on-screen copy. Saved SVGs
/// carry their own white background and fixed print colours.
pub fn Scene::svg(
  self : Scene,
  screen : Bool,
  f : (Double) -> String,
) -> String {
  fn ink(c : String) -> String {
    if !valid_ink(c) {
      return "#141820"
    }
    if screen {
      screen_color(c)
    } else {
      c
    }
  }
  let out = StringBuilder()
  let mm = 72.0 / 25.4
  let w = self.width
  let h = self.height
  let family = if screen {
    "Inter, Microsoft YaHei, sans-serif"
  } else {
    "Times New Roman, Liberation Serif, serif"
  }
  let paper = if screen { "var(--paper)" } else { "white" }
  out.write_string(
    "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"" +
    f(w / mm) +
    "mm\" height=\"" +
    f(h / mm) +
    "mm\" viewBox=\"0 0 " +
    f(w) +
    " " +
    f(h) +
    "\" font-family=\"" +
    family +
    "\" stroke-linejoin=\"round\"><rect width=\"100%\" height=\"100%\" fill=\"" +
    paper +
    "\"/>",
  )
  for item in self.items {
    match item {
      Line(m) => {
        let width = if screen && m.color == "#3979ed" {
          Double::max(0.57, m.weight)
        } else {
          m.weight
        }
        out.write_string(
          "<path fill=\"none\" stroke=\"" +
          ink(m.color) +
          "\" stroke-width=\"" +
          f(width) +
          "\" ",
        )
        if m.dash != "" && valid_dash(m.dash) {
          out.write_string("stroke-dasharray=\"" + m.dash + "\" ")
        }
        out.write_string("d=\"M")
        for i in 0..<m.pts.length() {
          let p = m.pts[i]
          if p.length() < 2 {
            continue
          }
          if i > 0 {
            out.write_char('L')
          }
          out.write_string(f(p[0]) + " " + f(p[1]))
        }
        out.write_string("\"/>")
      }
      Label(m) => {
        let angle = if m.rotate { " rotate(-90)" } else { "" }
        out.write_string(
          "<text fill=\"" +
          ink(m.color) +
          "\" text-anchor=\"" +
          (if m.align == "start" || m.align == "end" {
            m.align
          } else {
            "middle"
          }) +
          "\" font-size=\"" +
          f(m.size) +
          "\" transform=\"translate(" +
          f(m.x) +
          " " +
          f(m.y) +
          ")" +
          angle +
          "\">",
        )
        out.write_string(@report.xml_escape(m.text))
        out.write_string("</text>")
      }
    }
  }
  out.write_string("</svg>")
  out.to_string()
}

///|
fn text_width(s : String) -> Double {
  let mut length = 0.0
  for c in s {
    length += match c {
      'i' | 'l' | '.' | ',' | ':' | ' ' => 0.25
      'f' | 't' | '(' | ')' => 0.33
      _ => if c >= 'A' && c <= 'Z' { 0.66 } else { 0.5 }
    }
  }
  length
}

///|
/// The standard PDF Times-Roman font is used for printable ASCII labels.
/// Escape literal delimiters. Each byte then corresponds to one code unit,
/// so the cross-reference table needs no platform-specific text encoding.
fn pdf_literal(s : String) -> String {
  let out = StringBuilder()
  for i in 0..<s.length() {
    let v = s[i].to_int()
    if v < 32 || v > 126 {
      out.write_char('?')
    } else {
      if v == 40 || v == 41 || v == 92 {
        out.write_char('\\')
      }
      out.write_string(s[i:i + 1].to_owned())
    }
  }
  out.to_string()
}

///|
pub fn Scene::pdf(self : Scene, f : (Double) -> String) -> String {
  let h = self.height
  let stream = StringBuilder()
  stream.write_string("1 j\n")
  for item in self.items {
    match item {
      Line(m) => {
        stream.write_string(
          rgb(m.color, f) +
          " RG " +
          f(m.weight) +
          " w [" +
          (if valid_dash(m.dash) { m.dash } else { "" }) +
          "] 0 d\n",
        )
        for i in 0..<m.pts.length() {
          let p = m.pts[i]
          if p.length() < 2 {
            continue
          }
          stream.write_string(
            f(p[0]) + " " + f(h - p[1]) + (if i == 0 { " m\n" } else { " l\n" }),
          )
        }
        stream.write_string("S\n")
      }
      Label(m) => {
        let align = match m.align {
          "middle" => 0.5
          "end" => 1.0
          _ => 0.0
        }
        let shift = m.size * text_width(m.text) * align
        let rotate = if m.rotate { "0 1 -1 0 " } else { "1 0 0 1 " }
        stream.write_string(
          "BT /F1 " + f(m.size) + " Tf " + rgb(m.color, f) + " rg " + rotate,
        )
        stream.write_string(
          f(m.x) +
          " " +
          f(h - m.y) +
          " Tm " +
          f(-shift) +
          " 0 Td (" +
          pdf_literal(m.text) +
          ") Tj ET\n",
        )
      }
    }
  }
  let data = stream.to_string()
  let objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " +
    f(self.width) +
    " " +
    f(h) +
    "] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman >>",
    "<< /Length " +
    data.length().to_string() +
    " >>\nstream\n" +
    data +
    "endstream",
  ]
  let out = StringBuilder()
  let header = "%PDF-1.4\n"
  out.write_string(header)
  let mut offset = header.length()
  let xref = StringBuilder()
  xref.write_string("xref\n0 6\n0000000000 65535 f\r\n")
  for i in 0..<objects.length() {
    let value = offset.to_string()
    xref.write_string(
      "0000000000"[:10 - value.length()].to_owned() + value + " 00000 n\r\n",
    )
    let obj = (i + 1).to_string() + " 0 obj\n" + objects[i] + "\nendobj\n"
    out.write_string(obj)
    offset += obj.length()
  }
  out.write_string(xref.to_string())
  out.write_string(
    "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
    offset.to_string() +
    "\n%%EOF\n",
  )
  out.to_string()
}

///|
fn valid_dash(s : String) -> Bool {
  s.iter().all(fn(c) { c == ' ' || c == '.' || (c >= '0' && c <= '9') })
}

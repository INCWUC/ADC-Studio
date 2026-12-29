///|
/// JS needs a transferable double buffer for the browser and worker.
/// No sample data crosses a JSON or per-element FFI boundary.
#cfg(target="js")
pub extern "js" fn zeroes(n : Int32) -> FixedArray[Double] =
  #| (n) => new Float64Array(n)

///|
#cfg(not(target="js"))
pub fn zeroes(n : Int32) -> FixedArray[Double] {
  FixedArray::make(n, 0.0)
}

///|
/// Reusable, in-place, unnormalised forward DFT. The input vectors must be
/// distinct. A plan owns its scratch storage; use separate plans concurrently.
pub struct FftPlan {
  length : Int32
  run : (FixedArray[Double], FixedArray[Double]) -> Unit
}

///|
fn radix2(re : FixedArray[Double], im : FixedArray[Double]) -> Unit {
  let n = re.length()
  let mut j = 0
  for i = 1; i < n; i = i + 1 {
    let mut bit = n >> 1
    while (j & bit) != 0 {
      j = j ^ bit
      bit = bit >> 1
    }
    j = j ^ bit
    if i < j {
      let a = re[j]
      let b = im[j]
      re[j] = re[i]
      im[j] = im[i]
      re[i] = a
      im[i] = b
    }
  }
  for size = 2; size <= n; size = size * 2 {
    let angle = -2.0 * @math.PI / size.to_double()
    let ar = @math.cos(angle)
    let ai = @math.sin(angle)
    let h = size / 2
    for start = 0; start < n; start = start + size {
      let mut wr = 1.0
      let mut wi = 0.0
      for k = start; k < start + h; k = k + 1 {
        let tr = wr * re[k + h] - wi * im[k + h]
        let ti = wr * im[k + h] + wi * re[k + h]
        re[k + h] = re[k] - tr
        im[k + h] = im[k] - ti
        re[k] = re[k] + tr
        im[k] = im[k] + ti
        let old = wr
        wr = wr * ar - wi * ai
        wi = old * ai + wi * ar
      }
    }
  }
}

///|
/// Bluestein convolution. Only the work arrays are padded. The returned
/// transform has exactly n bins at the original resolution.
fn chirp(n : Int32) -> (FixedArray[Double], FixedArray[Double]) -> Unit {
  let mut size = 1
  while size < 2 * n - 1 {
    size = size * 2
  }
  let c = zeroes(n)
  let s = zeroes(n)
  let br = zeroes(size)
  let bi = zeroes(size)
  let ar = zeroes(size)
  let ai = zeroes(size)
  let scale = size.to_double()
  let length = n.to_double()
  for i in 0..<n {
    // All integer squares through (2^20-1)^2 are exact in binary64, but
    // i*i written in Int would overflow at i=46341.
    let x = i.to_double()
    let phase = @math.PI * (x * x % (2.0 * length)) / length
    c[i] = @math.cos(phase)
    s[i] = @math.sin(phase)
    br[i] = c[i]
    bi[i] = s[i]
    if i > 0 {
      br[size - i] = c[i]
      bi[size - i] = s[i]
    }
  }
  radix2(br, bi)
  fn(re, im) {
    for i in 0..<n {
      ar[i] = re[i] * c[i] + im[i] * s[i]
      ai[i] = im[i] * c[i] - re[i] * s[i]
    }
    for i in n..<size {
      ar[i] = 0.0
      ai[i] = 0.0
    }
    radix2(ar, ai)
    for i in 0..<size {
      let u = ar[i] * br[i] - ai[i] * bi[i]
      ai[i] = -(ar[i] * bi[i] + ai[i] * br[i])
      ar[i] = u
    }
    radix2(ar, ai)
    for i in 0..<n {
      re[i] = (ar[i] * c[i] - ai[i] * s[i]) / scale
      im[i] = (-ai[i] * c[i] - ar[i] * s[i]) / scale
    }
  }
}

///|
/// Plan a transform with 1 through 1048576 complex samples. Invalid
/// requests are rejected before allocation.
pub fn FftPlan::new(n : Int32) -> FftPlan? {
  if n <= 0 || n > 1048576 {
    return None
  }
  Some({ length: n, run: if (n & (n - 1)) == 0 { radix2 } else { chirp(n) }, })
}

///|
/// On a shape error leave both inputs unchanged and return false.
pub fn FftPlan::forward(
  self : FftPlan,
  re : FixedArray[Double],
  im : FixedArray[Double],
) -> Bool {
  if re.length() != self.length ||
    im.length() != self.length ||
    physical_equal(re, im) {
    return false
  }
  (self.run)(re, im)
  true
}

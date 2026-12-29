///|
/// All port charges are in fC. The energy drawn from Vref and Vcm is in fJ.
pub(all) struct SwitchStep {
  vp : Double
  vn : Double
  diff : Double
  cm : Double
  code : Int32
  decision : Int32
  energy : Double
  charge : FixedArray[Double]
  state : FixedArray[String]
}

///|
pub(all) struct Switching {
  rows : FixedArray[SwitchStep]
  energy : Double
  q : FixedArray[Double]
  code : Int32
}

///|
priv struct Port {
  bit : Int32
  cap : Double
  mut level : Double
}

///|
priv struct SideState {
  caps : ArraySide
  ports : Array[Port]
  node : FixedArray[Double]
  mut top : Double
}

///|
fn initial(mode : String, positive : Bool) -> Double {
  match mode {
    "conventional" => if positive { 1.0 } else { 0.0 }
    "mono" => 1.0
    "up" => 0.0
    _ => 0.5
  }
}

///|
fn SideState::pins(side : SideState, bit : Int32) -> String {
  let desc = StringBuilder()
  for port in side.ports {
    if port.bit == bit {
      desc.write_string(
        if port.level == 0.0 {
          "0"
        } else if port.level == 0.5 {
          "M"
        } else {
          "1"
        },
      )
    }
  }
  desc.to_string()
}

///|
/// Switch one side while charging *all* nodes that remain connected.
/// Ground collects bottom parasitics, the dummy and the bridge shunts.
fn connect(
  s : SideState,
  a : Network,
  bit : Int32,
  target : Double,
  q : FixedArray[Double],
) -> Unit {
  let c = a.c
  let v = c.vref
  let mut injection = 0.0
  for p in s.ports {
    if p.bit == bit {
      injection = injection + p.cap * (target - p.level) * v
    }
  }
  if injection == 0.0 {
    return
  }
  for k in 0..<c.sections {
    s.node[k] = injection * s.caps.inv[k][a.group[bit]]
  }
  s.top = s.top + s.node[0]
  q[0] = q[0] -
    (
      s.caps.dummy * s.node[c.sections - 1] +
      c.top * s.node[0] +
      injection * c.bottom / 100.0
    )
  for k in 1..<c.sections {
    q[0] = q[0] - c.bridgePar * s.node[k]
  }
  for p in s.ports {
    let old = p.level
    if p.bit == bit {
      p.level = target
    }
    let idx = (p.level * 2.0).to_int()
    q[idx] = q[idx] +
      p.cap *
      ((p.level - old) * v * (1.0 + c.bottom / 100.0) - s.node[a.group[p.bit]])
  }
}

///|
/// Settled-state comparison of standard and per-bit policies. Greedy modes
/// revert failed tentative switches. Other modes switch after the decision.
pub fn switching(
  a : Network,
  mode : String,
  input : Double,
  record : Bool,
) -> Switching {
  let c = a.c
  let v = c.vref
  let greedy = mode == "conventional" || mode == "vcm"
  let rules = if mode == "custom" {
    c.pattern
  } else {
    FixedArray::make(a.n, mode)
  }
  let span = match mode {
    "conventional" => input
    "vcm" => input / 2.0
    _ => input - 0.5
  }
  fn side(caps : ArraySide, positive : Bool) -> SideState {
    let ports : Array[Port] = []
    for i in 0..<a.n {
      let cap = caps.caps[i]
      if rules[i] == "split" {
        ports.push({ bit: i, cap: cap / 2.0, level: 1.0, })
        ports.push({ bit: i, cap: cap / 2.0, level: 0.0, })
      } else {
        ports.push({ bit: i, cap, level: initial(rules[i], positive), })
      }
    }
    {
      ports,
      caps,
      top: v * (0.5 + (if positive { span } else { -span })),
      node: @dsp.zeroes(c.sections),
    }
  }
  let positive = side(a.p, true)
  let negative = side(a.m, false)
  let q : FixedArray[Double] = [0.0, 0.0, 0.0]
  let rows : Array[SwitchStep] = []
  fn set(i : Int32, bit : Bool, reset : Bool) -> Unit {
    let x = rules[i]
    let pos = if reset {
      initial(x, true)
    } else if x == "hold" {
      0.5
    } else if bit {
      0.0
    } else {
      1.0
    }
    let neg = if reset { initial(x, false) } else { 1.0 - pos }
    connect(positive, a, i, pos, q)
    connect(negative, a, i, neg, q)
  }
  fn energy() -> Double {
    v * (q[2] + 0.5 * q[1])
  }
  let mut word = 0.0
  let levels = 1 << c.bits
  for i in 0..<a.n {
    if greedy {
      set(i, true, false)
    }
    let vp = positive.top
    let vn = negative.top
    let yes = vp >= vn - 1.0e-12
    if yes {
      word = word + c.weights[i]
    }
    if greedy && !yes {
      set(i, false, true)
    }
    if !greedy && i != a.n - 1 {
      set(i, yes, false)
    }
    if record {
      let state = FixedArray::makei(a.n, fn(j) {
        positive.pins(j) + "/" + negative.pins(j)
      })
      rows.push({
        vp,
        vn,
        diff: vp - vn,
        cm: (vp + vn) / 2.0,
        code: quantize(word, levels),
        decision: if yes {
          1
        } else {
          0
        },
        energy: energy(),
        charge: q.copy(),
        state,
      })
    }
  }
  {
    energy: energy(),
    rows: FixedArray::from_array(rows[:]),
    q,
    code: quantize(word, levels),
  }
}

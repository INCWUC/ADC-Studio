///|
test "templates and compact files cannot smuggle session inputs or a benchmark" {
  let p : @session.ProjectLayout = {
    records: 1,
    users: 1,
    active: 0,
    template: false,
    compact: true,
    has_blocks: true,
    has_external: false,
    has_lab: false,
    has_map: false,
  }
  assert_true(p.valid())
  assert_false({ ..p, has_external: true, }.valid())
  assert_false({ ..p, has_lab: true, }.valid())
  assert_false({ ..p, has_map: true, }.valid())
  let template = {
    ..p,
    template: true,
    compact: false,
    records: 0,
    users: 0,
    active: -1,
    has_blocks: false,
  }
  assert_true(template.valid())
  assert_false({ ..template, has_blocks: true, }.valid())
  let full = {
    ..p,
    records: 11,
    users: 8,
    compact: false,
    has_external: true,
    has_lab: true,
    has_map: true,
  }
  assert_true(full.valid())
  assert_false({ ..full, users: 9, }.valid())
  assert_false({ ..full, active: 11, }.valid())
}

///|
test "selected sample interval is integral, nonempty, and contained in the active waveform" {
  assert_true(@session.valid_region(0, 1024, 1024))
  assert_false(@session.valid_region(0.5, 5, 8))
  assert_false(@session.valid_region(12, 12, 20))
  assert_false(@session.valid_region(0, 32, 31))
  assert_false(@session.valid_region(0, 0.0 / 0.0, 31))
}

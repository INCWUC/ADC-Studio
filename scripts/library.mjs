// Rows are the canonical source. Store related values together so the compressor can
// match names, units and runs of missing measurements across publications.
function bibFields(r) {
  return [r.authors.replaceAll('; ', ' and '), r.title, r.url, r.doi]
}
export function columns(rows) {
  const keys = Object.keys(rows[0])
  return Object.fromEntries(
    keys.map((key) => [
      key,
      rows.map((row) => {
        if (key !== 'bib') return row[key]
        let text = row.bib
        for (const [j, field] of bibFields(row).entries()) {
          if (field?.length > 8) text = text.replaceAll(field, () => '\x1f' + j)
        }
        return text
      }),
    ]),
  )
}

export function unpack(columns) {
  const keys = Object.keys(columns)
  return columns[keys[0]].map((_, i) => {
    const row = Object.fromEntries(keys.map((k) => [k, columns[k][i]]))
    if (row.bib) {
      const fields = bibFields(row)
      row.bib = row.bib.replace(/\x1f([0-3])/g, (_, k) => fields[k])
    }
    return row
  })
}

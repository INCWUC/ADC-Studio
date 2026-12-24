import { strToU8, zipSync } from 'fflate'
const xml = (s: string) =>
  s
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
const rel = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const sheet = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
const pre = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
function relationships(entries: string[][]) {
  return (
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    entries
      .map(
        ([type, target], i) =>
          '<Relationship Id="rId' + (i + 1) + '" Type="' + rel + '/' + type + '" Target="' + target + '"/>',
      )
      .join('') +
    '</Relationships>'
  )
}
// Inline strings (including untrusted filenames) are never formulas.
export function workbook(rows: (string | number | undefined)[][]) {
  const column = (n: number): string =>
    (n > 26 ? column(Math.floor((n - 1) / 26)) : '') + String.fromCharCode(65 + ((n - 1) % 26))
  const last = column(rows[0].length) + rows.length
  const types = 'application/vnd.openxmlformats-officedocument.spreadsheetml.'
  const cells = rows
    .map(
      (r, i) =>
        '<row r="' +
        (i + 1) +
        '">' +
        r
          .map((v, j) => {
            if (v === undefined || (typeof v === 'number' && !Number.isFinite(v))) return ''
            const start = '<c r="' + column(j + 1) + (i + 1) + '" s="' + (i ? 0 : 1) + '"'
            return typeof v === 'number'
              ? start + '><v>' + v + '</v></c>'
              : start + ' t="inlineStr"><is><t xml:space="preserve">' + xml(v) + '</t></is></c>'
          })
          .join('') +
        '</row>',
    )
    .join('')
  const files: Record<string, string> = {
    '[Content_Types].xml':
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="' +
      types +
      'sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="' +
      types +
      'worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="' +
      types +
      'styles+xml"/></Types>',
    '_rels/.rels': relationships([['officeDocument', 'xl/workbook.xml']]),
    'xl/workbook.xml':
      '<workbook xmlns="' +
      sheet +
      '" xmlns:r="' +
      rel +
      '"><sheets><sheet name="PVT" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationships([
      ['worksheet', 'worksheets/sheet1.xml'],
      ['styles', 'styles.xml'],
    ]),
    'xl/styles.xml':
      '<styleSheet xmlns="' +
      sheet +
      '"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF2152AC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>',
    'xl/worksheets/sheet1.xml':
      '<worksheet xmlns="' +
      sheet +
      '"><sheetViews><sheetView workbookViewId="0"><pane xSplit="1" ySplit="1" topLeftCell="B2" activePane="bottomRight" state="frozen"/></sheetView></sheetViews><cols>' +
      rows[0]
        .map(
          (_, i) =>
            '<col min="' +
            (i + 1) +
            '" max="' +
            (i + 1) +
            '" width="' +
            ([0, 19, 20, 21].includes(i) ? 42 : 18) +
            '" customWidth="1"/>',
        )
        .join('') +
      '</cols><sheetData>' +
      cells +
      '</sheetData><autoFilter ref="A1:' +
      last +
      '"/></worksheet>',
  }
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(pre + v)])))
}

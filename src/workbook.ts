import { capFields, type Issue, type LabelRow, type Styles } from './model'

export interface WorkbookContents {
  rows: LabelRow[]
  styles: Styles
}

// Most edits replace just one immutable row. Compare its content as well so
// restoring the original text or styling doesn't leave a spurious quit prompt.
export function hasEdits(current: WorkbookContents, original: WorkbookContents) {
  return (current.styles !== original.styles && JSON.stringify(current.styles) !== JSON.stringify(original.styles)) ||
    current.rows.length !== original.rows.length || current.rows.some((row, index) => {
      const saved = original.rows[index]
      if (row === saved) return false
      return row.lines.some((line, i) => line !== saved.lines[i]) ||
        row.cap.some((line, i) => line !== saved.cap[i]) ||
        JSON.stringify(row.formatting ?? {}) !== JSON.stringify(saved.formatting ?? {})
    })
}

// Cap 1 normally holds the ID. If omitted, use the first populated cap line.
// Compare text exactly after trimming outer whitespace, including leading zeros.
export function duplicateCaps(rows: LabelRow[]) {
  const groups = new Map<string, number[]>()
  const warnings = new Map<number, Issue>()
  for (const row of rows) {
    const id = row.cap.find(line => line.trim())?.trim()
    if (!id) continue
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(row.row)
  }
  for (const row of rows) {
    const index = row.cap.findIndex(line => line.trim())
    if (index === -1) continue
    const matches = groups.get(row.cap[index].trim())!
    if (matches.length < 2) continue
    const other = matches[0] === row.row ? matches[1] : matches[0]
    const more = matches.length > 2 ? ' and ' + (matches.length - 2) + ' more' : ''
    warnings.set(row.row, { row: row.row, field: capFields[index],
      message: 'Duplicate cap ID with row ' + other + more + '. Check that this is intentional.' })
  }
  return warnings
}

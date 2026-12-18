import ExcelJS from 'exceljs'
import { capFields, emptyRows, hasLabelText, textFields, tubeFields, type Issue, type LabelRow } from './model'

const headers = [...textFields, 'Copies'] as const
type Header = (typeof headers)[number]
type ImportResult = { rows: LabelRow[]; errors: Issue[]; warnings?: Issue[] }

// A null result means the displayed value can't be recovered reliably.
// In particular, don't mistake a formula with no cached result for a blank cell.
function readValue(cell: ExcelJS.Cell, field: Header): string | null {
  if (cell.isMerged) return null
  let value = cell.value
  if (value == null) return ''
  if (typeof value === 'object') {
    if ('richText' in value) return value.richText.map(part => part.text).join('')
    if ('text' in value) return value.text
    if ('result' in value) value = value.result
  }
  if (typeof value === 'string') return value
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE'
  if (typeof value !== 'number' || !Number.isFinite(value)) return null
  if (field === 'Copies') return String(value)

  // Larger numeric IDs may already have lost digits. Require an explicit text cell.
  if (Number.isInteger(value) && !Number.isSafeInteger(value)) return null
  const format = cell.numFmt
  if (!format || format === '@' || format === 'General') return String(value)
  if (/^0+$/.test(format) && Number.isSafeInteger(value) && value >= 0) {
    return String(value).padStart(format.length, '0')
  }
  return null
}

export async function importExcel(data: ArrayBuffer): Promise<ImportResult> {
  const rows: LabelRow[] = []
  const errors: Issue[] = []
  const warnings: Issue[] = []
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(data)
  } catch {
    errors.push({ row: 1, field: 'Workbook', message: 'Save as an unprotected .xlsx in Excel and try again.' })
    return { rows, errors }
  }
  const sheet = workbook.getWorksheet('Labels')
  if (!sheet) {
    errors.push({ row: 1, field: 'Worksheet', message: 'Name the worksheet “Labels”.' })
    return { rows, errors }
  }

  const columns = new Map<Header, number>()
  sheet.getRow(1).eachCell((cell, column) => {
    const name = cell.text.trim().toLowerCase()
    // The original five-column template called the first cap line "Cap".
    const field = name === 'cap' ? capFields[0] : headers.find(header => header.toLowerCase() === name)
    if (!field) {
      if (/^cap\s*\d+$/.test(name)) {
        errors.push({ row: 1, field: cell.text, message: 'Use only “Cap 1”, “Cap 2” and “Cap 3” for cap text.' })
      }
      return
    }
    if (columns.has(field)) {
      const message = field === capFields[0] ? 'Keep only one “Cap 1” or “Cap” header.'
        : `Remove the duplicate “${field}” header.`
      errors.push({ row: 1, field, message })
    }
    columns.set(field, column)
  })
  for (const field of [...tubeFields, capFields[0], 'Copies'] as const) {
    if (!columns.has(field)) {
      errors.push({ row: 1, field, message: `Add the missing “${field}” header.` })
    }
  }
  if (errors.length) return { rows, errors }

  let total = 0
  let expectedRow = 2
  sheet.eachRow((source, row) => {
    if (row === 1) return
    const before = errors.length
    const formulas: Header[] = []
    function read(field: Header) {
      const column = columns.get(field)
      if (column === undefined) return '' // Optional Cap 2 or Cap 3.
      const cell = source.getCell(column)
      if (cell.type === ExcelJS.ValueType.Formula) formulas.push(field)
      const value = readValue(cell, field)
      if (value == null) {
        const message = field === 'Copies'
          ? 'Use an unmerged cell with a whole number, or leave it blank.'
          : 'Paste the displayed text into an unmerged cell formatted as Text.'
        errors.push({ row, field, message })
        return ''
      }
      if (/[\r\n\t\u2028\u2029]/.test(value)) {
        errors.push({ row, field, message: 'Use a separate field for each line of text.' })
      }
      return value
    }

    const lines: LabelRow['lines'] = [read('Line 1'), read('Line 2'), read('Line 3')]
    const cap: LabelRow['cap'] = [read('Cap 1'), read('Cap 2'), read('Cap 3')]
    const count = read('Copies').trim()
    const invalid = errors.length > before
    const hasText = hasLabelText(lines, cap)
    // ExcelJS skips absent rows. Wait for the next occupied row so that
    // unused rows below the last entry never count as a gap.
    if (!invalid && !hasText && !count) return
    if (row > expectedRow) errors.splice(before, 0, emptyRows(expectedRow, row - 1))
    expectedRow = row + 1
    if (invalid) return
    if (!hasText) {
      errors.push({ row, field: 'Copies', message: 'Add tube or cap text, or delete this row.' })
      return
    }
    const copies = count === '' ? 1 : Number(count)
    if ((count && !/^\d+$/.test(count)) || !Number.isSafeInteger(copies) || copies < 1) {
      errors.push({ row, field: 'Copies', message: 'Enter a positive whole number or leave blank for one.' })
      return
    }
    if (!Number.isSafeInteger(total + copies)) {
      errors.push({ row, field: 'Copies', message: 'Reduce Copies so the total can be counted exactly.' })
      return
    }
    total += copies
    if (source.hidden) {
      warnings.push({ row, field: 'Hidden row', message: 'This row is hidden in Excel and will be included.' })
    }
    if (formulas.length) {
      warnings.push({ row, field: formulas.join(', '),
        message: 'Formula results are saved values and may be outdated. Verify them or paste values in Excel.' })
    }
    rows.push({ row, lines, cap, copies })
  })
  if (!rows.length && !errors.length) {
    errors.push({ row: 2, field: 'Labels', message: 'Enter tube or cap text below the headers.' })
  }
  return warnings.length ? { rows, errors, warnings } : { rows, errors }
}

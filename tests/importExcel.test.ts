import { readFileSync } from 'node:fs'
import ExcelJS from 'exceljs'
import { describe, expect, it } from 'vitest'
import { importExcel } from '../src/importExcel'
import { planBatch } from '../src/print/plan'

const headers = ['Line 1', 'Line 2', 'Line 3', 'Cap', 'Copies']

function readFile(path: string) {
  return importExcel(new Uint8Array(readFileSync(path)).buffer)
}

async function readRows(rows: ExcelJS.CellValue[][], name = 'Labels') {
  const workbook = new ExcelJS.Workbook()
  workbook.addWorksheet(name).addRows(rows)
  return importExcel(await workbook.xlsx.writeBuffer())
}

describe('Excel import', () => {
  it('reads the downloadable template in worksheet order with all copies', async () => {
    const { rows, errors } = await readFile('public/DYMOmite-template.xlsx')
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { row: 2, lines: ['pBRP007', 'Prep A', 'BRP'], cap: ['007', '', ''], copies: 2 },
      { row: 3, lines: ['pBRP008', 'Prep B', 'BRP'], cap: ['008', 'B', 'BRP'], copies: 1 },
    ])
    expect(planBatch(rows, 1, 3).map(item => item.row.cap)).toEqual([
      ['007', '', ''], ['007', '', ''], ['008', 'B', 'BRP'],
    ])
  })

  it('preserves every field and the order of all 96 labels in the original five-column format', async () => {
    const { rows, errors } = await readFile('tests/fixtures/DYMOmite-96.xlsx')
    expect(errors).toEqual([])
    expect(rows).toHaveLength(96)
    rows.forEach((label, i) => {
      const id = String(i + 1).padStart(3, '0')
      expect(label).toEqual({
        row: i + 2, lines: [`pBRP${id}`, `Prep ${i + 1}`, 'BRP'], cap: [id, '', ''], copies: 1,
      })
    })
  })

  it('reports gaps, defaults blank counts and keeps valid rows beside errors for review', async () => {
    const { rows, errors } = await readFile('tests/fixtures/edge-cases.xlsx')
    expect(errors).toMatchObject([
      { row: 3, field: 'Labels', code: 'blank', message: expect.stringMatching(/empty/i) },
      { row: 4, field: 'Copies' }, { row: 5, field: 'Copies' },
    ])
    expect(rows).toEqual([
      { row: 2, lines: ['pBRP007', '5 µL', '4 °C'], cap: ['007', '', ''], copies: 1 },
      { row: 6, lines: ['pBRP009', 'Prep C', 'BRP'], cap: ['CAP-IDENTIFIER-TOO-LONG-009', '', ''], copies: 1 },
      { row: 7, lines: ['pBRP010', 'Prep D', 'BRP'], cap: ['', '', ''], copies: 1 },
      { row: 8, lines: ['', '', ''], cap: ['011', '', ''], copies: 1 },
    ])
  })

  it('reports each run of empty rows from row 2 through the last label only', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Labels')
    sheet.addRow([...headers, 'Notes'])
    sheet.getCell('A2').numFmt = '@'
    sheet.getCell('A3').value = '   '
    sheet.getCell('F4').value = 'note only'
    sheet.getCell('D5').value = '007'
    sheet.getCell('A8').value = 'tube'
    sheet.getCell('E9').value = ' '
    sheet.getCell('F10').value = 'trailing note'
    sheet.getCell('D100').numFmt = '000'

    const { rows, errors } = await importExcel(await workbook.xlsx.writeBuffer())
    expect(rows.map(label => label.row)).toEqual([5, 8])
    expect(errors).toMatchObject([
      { row: 2, field: 'Labels', code: 'blank', message: expect.stringMatching(/Rows 2–4.*empty/i) },
      { row: 6, field: 'Labels', code: 'blank', message: expect.stringMatching(/Rows 6–7.*empty/i) },
    ])
  })

  it('keeps field errors on populated rows separate from gaps', async () => {
    const { errors } = await readRows([
      headers, ['tube'], ['', '', '', '', 2], ['tube', '', '', '', 0],
      [], [{ error: '#N/A' }], ['', '', '', '007'],
    ])
    expect(errors).toMatchObject([
      { row: 3, field: 'Copies' }, { row: 4, field: 'Copies' },
      { row: 5, field: 'Labels', code: 'blank' }, { row: 6, field: 'Line 1' },
    ])
  })

  it('identifies missing and duplicate headers by name in row 1', async () => {
    const missing = await readFile('tests/fixtures/missing-header.xlsx')
    expect(missing.errors).toMatchObject([{ row: 1, field: 'Cap 1' }])
    const duplicate = await readRows([[...headers, ' cap ']])
    expect(duplicate.errors).toMatchObject([{ row: 1, field: 'Cap 1' }])
    const invalid = await readRows([[...headers, 'Cap 1', 'Cap 2', ' CAP 2 ', 'Cap 4']])
    expect(invalid.errors).toMatchObject([
      { row: 1, field: 'Cap 1' }, { row: 1, field: 'Cap 2' }, { row: 1, field: 'Cap 4' },
    ])
  })

  it('reads reordered cap lines without shifting blank fields or losing cap-only rows and copies', async () => {
    const { rows, errors } = await readRows([
      ['Cap 3', 'Line 1', 'Copies', 'Cap 1', 'Line 2', 'Line 3', ' cap 2 '],
      ['BRP', 'tube', 2, '007', '', '', 'A'],
      ['', '', 3, '', '', '', '008'],
      ['009'],
      ['B', '', '', '010'],
    ])
    expect(errors).toEqual([])
    expect(rows).toEqual([
      { row: 2, lines: ['tube', '', ''], cap: ['007', 'A', 'BRP'], copies: 2 },
      { row: 3, lines: ['', '', ''], cap: ['', '008', ''], copies: 3 },
      { row: 4, lines: ['', '', ''], cap: ['', '', '009'], copies: 1 },
      { row: 5, lines: ['', '', ''], cap: ['010', '', 'B'], copies: 1 },
    ])
    expect(planBatch(rows, 2, 6).map(item => item.row.cap)).toEqual([
      ['007', 'A', 'BRP'], ['', '008', ''], ['', '008', ''], ['', '008', ''], ['', '', '009'],
    ])
  })

  it('validates additional cap cells even when the first line is blank', async () => {
    const { rows, errors } = await readRows([
      [...headers, 'Cap 2', 'Cap 3'],
      ['', '', '', '', 2, 'A\nB', { error: '#N/A' }],
    ])
    expect(rows).toEqual([])
    expect(errors).toMatchObject([{ row: 2, field: 'Cap 2' }, { row: 2, field: 'Cap 3' }])
  })

  it('matches reordered columns and preserves spaces, rich text and numeric zero masks', async () => {
    const workbook = new ExcelJS.Workbook()
    const sheet = workbook.addWorksheet('Labels')
    sheet.addRow(['cap', 'Line 2', 'Line 3', 'Line 1', ' Copies ', 'Notes'])
    sheet.addRow([7, ' Prep A ', { richText: [{ text: 'B' }, { text: 'RP' }] }, '007', '02', 'ignore'])
    sheet.getCell('A2').numFmt = '000'
    const result = await importExcel(await workbook.xlsx.writeBuffer())
    expect(result).toEqual({
      rows: [{ row: 2, lines: ['007', ' Prep A ', 'BRP'], cap: ['007', '', ''], copies: 2 }],
      errors: [],
    })
  })

  it('rejects invalid counts without truncating, coercing or defaulting them', async () => {
    const invalid = [0, -2, 1.5, true, '1e2', '2x', '0x10', '9007199254740992']
    const { rows, errors } = await readRows([
      headers, ...invalid.map(count => ['tube', '', '', '', count]),
    ])
    expect(rows).toEqual([])
    expect(errors).toMatchObject(invalid.map((_, i) => ({ row: i + 2, field: 'Copies' })))
  })

  it('requires text for large numeric identifiers and rejects inexact label totals', async () => {
    const { rows, errors } = await readRows([
      headers,
      [1e20],
      ['100000000000000000000', '', '', '', '9007199254740991'],
      ['B', '', '', '', 1],
    ])
    expect(rows).toMatchObject([{ lines: ['100000000000000000000', '', ''] }])
    expect(errors).toMatchObject([{ row: 2, field: 'Line 1' }, { row: 4, field: 'Copies' }])
  })

  it('uses cached formula text and reports cells that cannot be read as a single line', async () => {
    const { rows, errors } = await readRows([
      headers,
      ['A', '', '', { formula: 'TEXT(7,"000")', result: '007' }],
      ['B', 'two\nlines', { error: '#N/A' }, { formula: 'A3' }],
    ])
    expect(rows).toEqual([{ row: 2, lines: ['A', '', ''], cap: ['007', '', ''], copies: 1 }])
    expect(errors).toMatchObject([
      { row: 3, field: 'Line 2' }, { row: 3, field: 'Line 3' }, { row: 3, field: 'Cap 1' },
    ])
  })

  it('reports corrupt files, wrong sheet names and empty sheets', async () => {
    expect((await importExcel(new ArrayBuffer(8))).errors).toMatchObject([{ field: 'Workbook' }])
    expect((await readRows([headers], 'Sheet1')).errors).toMatchObject([{ field: 'Worksheet' }])
    expect((await readRows([headers, ['  ']])).errors).toMatchObject([{ row: 2, field: 'Labels' }])
  })
})

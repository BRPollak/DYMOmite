import { describe, expect, it } from 'vitest'
import { clearFormatting, editField, formatSelection, isApplied, textRuns } from '../src/formatting'
import { defaultStyle, type LabelRow } from '../src/model'

const row: LabelRow = { row: 2, lines: ['pBRP007', 'Prep A', 'BRP'], cap: ['007', '', ''], copies: 2 }
const middle = { field: 'Cap 1', start: 1, end: 2 } as const
const tail = { ...middle, end: 3 }
const runs = (r: LabelRow) => textRuns(r.cap[0], defaultStyle, r.formatting?.['Cap 1'])

describe('selected text formatting', () => {
  it('edits cap lines independently and clears formatting across all three', () => {
    const second = editField(row, 'Cap 2', 'AB', 2)
    const third = editField(second, 'Cap 3', 'CD', 2)
    const bold = formatSelection(third, { ...middle, field: 'Cap 2' }, 'bold', true)
    const styled = formatSelection(bold, { ...middle, field: 'Cap 3' }, 'italic', true)
    const edited = editField(styled, 'Cap 2', 'AZB', 2)
    expect(row.cap).toEqual(['007', '', ''])
    expect(edited.cap).toEqual(['007', 'AZB', 'CD'])
    expect(edited.formatting?.['Cap 2']?.[2]).toMatchObject({ bold: true })
    expect(edited.formatting?.['Cap 3']).toEqual(styled.formatting?.['Cap 3'])
    expect(clearFormatting(edited, 'cap').formatting).toEqual({})
  })

  it('combines overlapping styles, detects mixed selections and merges adjacent runs', () => {
    const bold = formatSelection(row, middle, 'bold', true)
    const both = formatSelection(bold, tail, 'italic', true)
    expect(isApplied(both, defaultStyle, 'bold', tail)).toBe(false)
    expect(isApplied(both, defaultStyle, 'italic', tail)).toBe(true)
    expect(runs(both)).toMatchObject([
      { text: '0', bold: false, italic: false },
      { text: '0', bold: true, italic: true },
      { text: '7', bold: false, italic: true },
    ])
    expect(runs(formatSelection(both, middle, 'bold', false))).toMatchObject([{ text: '0' }, { text: '07' }])
    expect(row.formatting).toBeUndefined()
  })

  it('keeps formatting attached when inserting or deleting identical digits', () => {
    const marked = formatSelection(row, middle, 'underline', true)
    expect(runs(editField(marked, 'Cap 1', '0007', 1))).toMatchObject([
      { text: '00' }, { text: '0', underline: true }, { text: '7' },
    ])
    expect(runs(editField(marked, 'Cap 1', '07', 0))[0].underline).toBe(true)
    expect(runs(editField(marked, 'Cap 1', '07', 1))[0].underline).toBe(false)
    expect(runs(editField(marked, 'Cap 1', '0AB7', 3))[1]).toMatchObject({ text: 'AB', underline: true })
    expect(runs(editField(editField(marked, 'Cap 1', '', 0), 'Cap 1', '007', 3))).toEqual(runs(row))
  })

  it('supports exceptions to whole-label settings and clears only the requested mark or piece', () => {
    const tube = formatSelection(row, { ...tail, field: 'Line 1' }, 'italic', true)
    const marked = formatSelection(formatSelection(tube, tail, 'bold', false), middle, 'underline', true)
    const style = { ...defaultStyle, bold: true }
    expect(isApplied(marked, style, 'bold', middle)).toBe(false)
    const reset = clearFormatting(marked, 'cap', 'bold')
    expect(isApplied(reset, style, 'bold', middle)).toBe(true)
    expect(isApplied(reset, style, 'underline', middle)).toBe(true)
    expect(clearFormatting(reset, 'cap')).toEqual(tube)
  })
})

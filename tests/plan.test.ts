import { describe, expect, it } from 'vitest'
import type { LabelRow } from '../src/model'
import { pairCount, planBatch, planCopies } from '../src/print/plan'

const tube: LabelRow = { row: 2, lines: ['Test A', '', ''], cap: ['', '', ''], copies: 2 }
const cap: LabelRow = { row: 3, lines: ['', '', ''], cap: ['', 'B', '008'], copies: 3 }

describe('continuous print plan', () => {
  it('counts one tube/cap combination as one label', () => {
    expect(pairCount(1)).toBe('1 label')
    expect(pairCount(3)).toBe('3 labels')
  })

  it('preserves workbook order and original copy numbers across range boundaries', () => {
    expect(planBatch([tube, cap], 2, 4)).toEqual([
      { number: 2, row: tube, copy: 2 },
      { number: 3, row: cap, copy: 1 },
      { number: 4, row: cap, copy: 2 },
    ])
    expect(planCopies(tube, 3).map(pair => pair.copy)).toEqual([1, 2, 3])
  })

  it('rejects a gap or blank edit anywhere in the file, even outside the requested range', () => {
    expect(() => planBatch([cap], 1, 1)).toThrow(/Row 2/)
    expect(() => planBatch([tube, { ...cap, row: 4 }], 1, 1)).toThrow(/Row 3/)
    expect(() => planBatch([tube, { ...cap, cap: ['  ', '', ''] }], 1, 1)).toThrow(/Row 3/)
    expect(() => planBatch([{ ...tube, lines: ['', '', ''] }, cap], 3, 4)).toThrow(/Row 2/)
  })

  it('rejects invalid counts and ranges before allocating copies', () => {
    for (const copies of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
      expect(() => planBatch([{ ...tube, copies }], 1, 1)).toThrow()
      expect(() => planCopies(tube, copies)).toThrow()
    }
    for (const [start, end] of [[0, 2], [2, 1], [1, 3], [1.5, 2]]) {
      expect(() => planBatch([tube], start, end)).toThrow(/range/)
    }
    const copies = Number.MAX_SAFE_INTEGER
    expect(() => planBatch([tube, { ...cap, copies }], 1, 1)).toThrow(/count/)
    expect(() => planBatch([{ ...tube, copies }], 1, copies)).toThrow(/100 labels/)
    expect(() => planCopies(tube, 101)).toThrow(/100/)
    expect(planBatch([{ ...tube, copies }], copies - 1, copies).map(p => p.copy)).toEqual([copies - 1, copies])
  })
})

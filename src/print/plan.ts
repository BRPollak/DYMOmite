import { emptyRows, hasLabelText, type LabelRow } from '../model'
import { maxBatchPairs, validCount } from './raster'

export interface BatchPair {
  number: number
  row: LabelRow
  copy: number
}

export interface LabelRange { first: number; last: number }

// Work in physical label numbers, never expanding the full workbook. Continue
// just beyond the last confirmed transfer and wrap to any earlier gaps.
export function nextRange(total: number, sent: LabelRange[]): LabelRange | undefined {
  const ranges = [...sent].sort((a, b) => a.first - b.first)
  function next(start: number) {
    let first = start
    let end = total
    for (const range of ranges) {
      if (range.last < first) continue
      if (range.first > first) {
        end = range.first - 1
        break
      }
      first = range.last + 1
    }
    if (first <= end) return { first, last: Math.min(end, first + (maxBatchPairs - 1)) }
  }
  return next((sent.at(-1)?.last ?? 0) + 1) ?? next(1)
}

export function pairCount(count: number) {
  return count + (count === 1 ? ' label' : ' labels')
}

// Check the entire worksheet even for a single-row test or a partial run.
// An edit after import can leave a blank row outside the selected range.
export function workbookError(rows: LabelRow[]) {
  if (!rows.length) return 'Add a label in row 2.'
  for (const [i, row] of rows.entries()) {
    if (row.row > i + 2) return 'Row ' + (i + 2) + ' · ' + emptyRows(i + 2, row.row - 1).message
    if (row.row !== i + 2) return 'Keep the labels in consecutive rows starting at row 2.'
    if (!hasLabelText(row.lines, row.cap)) return 'Row ' + row.row + ' is empty. Add tube or cap text.'
  }
}

export function planCopies(row: LabelRow, count: number): BatchPair[] {
  if (!validCount(count)) throw new Error('Enter a whole number of copies from 1 to ' + maxBatchPairs + '.')
  return Array.from({ length: count }, (_, i) => ({ row, copy: i + 1, number: i + 1 }))
}

// Label numbers are 1-based physical positions after applying Copies.
// Intersect before expanding so even a huge Copies cell stays bounded.
export function planBatch(rows: LabelRow[], first: number, last: number) {
  const error = workbookError(rows)
  if (error) throw new Error(error)
  let total = 0
  for (const row of rows) {
    if (!Number.isSafeInteger(row.copies) || row.copies < 1 || !Number.isSafeInteger(total + row.copies)) {
      throw new Error('Invalid copy count in row ' + row.row + '.')
    }
    total += row.copies
  }
  if (!Number.isSafeInteger(first) || !Number.isSafeInteger(last) || first < 1 || last < first || last > total) {
    throw new Error('Choose a label range from 1 to ' + total + '.')
  }
  if (!validCount(last - first + 1)) {
    throw new Error('Choose up to ' + maxBatchPairs + ' labels per run, including copies.')
  }

  const pairs: BatchPair[] = []
  let offset = 0
  for (const row of rows) {
    const end = Math.min(last, offset + row.copies)
    for (let number = Math.max(first, offset + 1); number <= end; number++) {
      pairs.push({ row, copy: number - offset, number })
    }
    offset += row.copies
    if (offset >= last) break
  }
  return pairs
}

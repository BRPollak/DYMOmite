import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { expect, it } from 'vitest'
import { calibration } from '../desktop/calibration'
import { importExcel } from '../src/importExcel'
import { defaultStyle } from '../src/model'
import { nextRange, planBatch } from '../src/print/plan'
import { andwinRoll, macRoll } from '../src/print/stock'
import { duplicateCaps, hasEdits } from '../src/workbook'

const read = (name: string) => importExcel(new Uint8Array(readFileSync('tests/fixtures/' + name + '.xlsx')).buffer)

it('flags hidden rows and cached formulas, including stale duplicate IDs', async () => {
  const { rows, errors, warnings } = await read('review-warnings')
  expect(errors).toEqual([])
  expect(warnings).toMatchObject([{ row: 3, field: 'Hidden row' }, { row: 3, field: 'Cap 1' }])
  expect([...duplicateCaps(rows).keys()]).toEqual([2, 3])
  rows[1].cap[0] = '1'
  expect(duplicateCaps(rows).size).toBe(0)
  rows[1].cap[0] = ' 001 '
  expect(duplicateCaps(rows).size).toBe(2)
  rows.forEach(row => { row.cap = ['', '', ''] })
  expect(duplicateCaps(rows).size).toBe(0)
})

it('detects workbook content and style changes, ignoring an unchanged draft', async () => {
  const { rows } = await read('long-run')
  const original = { rows, styles: { tube: defaultStyle, cap: defaultStyle } }
  const edited = structuredClone(original)
  expect(hasEdits(edited, original)).toBe(false)
  edited.rows[0].cap[0] = '009'
  expect(hasEdits(edited, original)).toBe(true)
  edited.rows[0].cap[0] = '001'
  expect(hasEdits(edited, original)).toBe(false)
  edited.styles.cap.points = 7
  expect(hasEdits(edited, original)).toBe(true)
})

it('persists only validated calibration and falls back on missing or corrupt data', () => {
  const dir = mkdtempSync(join(tmpdir(), 'dymomite-settings-'))
  try {
    const store = calibration(dir)
    expect(store.load()).toBeNull()
    expect(store.save({ ...macRoll, id: 'private' })).toBe(true)
    expect(calibration(dir).load()).toEqual(macRoll)
    expect(JSON.parse(readFileSync(join(dir, 'roll.json'), 'utf8'))).toEqual(macRoll)
    expect(store.save({ ...andwinRoll, width: '-1' })).toBe(false)
    expect(store.save({ capY: '10' })).toBe(false)
    expect(store.load()).toEqual(macRoll)
    expect(store.save(andwinRoll)).toBe(true)
    expect(store.load()).toEqual(andwinRoll)
    writeFileSync(join(dir, 'roll.json'), 'bad')
    expect(store.load()).toBeNull()
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

it('selects unsent physical labels across copies, stops, gaps and reprints', async () => {
  const { rows } = await read('long-run')
  expect(duplicateCaps(rows).size).toBe(0)
  const sent = [{ first: 1, last: 1 }, { first: 2, last: 100 }]
  const next = nextRange(201, sent)!
  expect(next).toEqual({ first: 101, last: 200 })
  expect(planBatch(rows, next.first, next.last)[0]).toMatchObject({ row: { row: 3 }, copy: 2 })
  expect(nextRange(201, [...sent, next])).toEqual({ first: 201, last: 201 })
  expect(nextRange(201, [...sent, next, { first: 201, last: 201 }])).toBeUndefined()
  expect(nextRange(201, [{ first: 50, last: 140 }, { first: 5, last: 20 }])).toEqual({ first: 21, last: 49 })
  expect(nextRange(201, [{ first: 50, last: 201 }])).toEqual({ first: 1, last: 49 })
  expect(nextRange(Number.MAX_SAFE_INTEGER, [])).toEqual({ first: 1, last: 100 })
})

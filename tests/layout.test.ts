import { describe, expect, it } from 'vitest'
import { layoutPair, mmPerPoint, stock, type Measure } from '../src/layout'
import { defaultStyle, type LabelRow, type TextStyle } from '../src/model'

// Synthetic metrics keep geometry tests independent of the OS font engine.
const measure: Measure = (text, { bold, italic }) => {
  const advance = text.length * (bold ? 0.7 : 0.6)
  return { advance, left: -0.02, right: advance + (italic ? 0.1 : 0), ascent: 0.75, descent: 0.125 }
}
const sample: LabelRow = { row: 3, lines: ['pBRP007', 'Prep A', 'BRP'], cap: ['007', '', ''], copies: 2 }
function layout(row: Partial<LabelRow> = {}, tube: Partial<TextStyle> = {}, cap: Partial<TextStyle> = {}) {
  return layoutPair({ ...sample, ...row }, {
    tube: { ...defaultStyle, ...tube }, cap: { ...defaultStyle, ...cap },
  }, measure)
}

describe('millimeter layout', () => {
  it('positions mixed styles by advance and fits italic overhang and underlines', () => {
    const plain = layout({ cap: ['12345', '', ''] }).cap
    const cap = layout({ cap: ['12345', '', ''], formatting: {
      'Cap 1': [{}, { bold: true }, { bold: true }, {}, { italic: true, underline: true }],
    } }).cap
    expect(cap.points).toBeLessThan(plain.points!)
    const [{ runs, y }] = cap.lines
    expect(runs.map(run => run.text)).toEqual(['1', '23', '4', '5'])
    const em = cap.points! * mmPerPoint
    expect(runs[2].x - runs[1].x).toBeCloseTo(1.4 * em)
    const edge = runs[3].x + 0.7 * em
    expect(runs[0].x - 0.02 * em).toBeCloseTo(-edge)
    expect(Math.hypot(edge, y + 0.195 * em)).toBeLessThanOrEqual(stock.diameter / 2 - stock.capInset)
    expect(layout({}, { italic: true }).tube.lines[0].runs[0].italic).toBe(true)
  })

  it('centers the cap text and keeps its corners in the usable circle', () => {
    for (const text of ['7', '007', '12345', 'CAP-IDENTIFIER-TOO-LONG-009']) {
      const { cap } = layout({ cap: [text, '', ''] })
      const [{ x, y }] = cap.lines
      const em = cap.points! * mmPerPoint
      const size = measure(text, defaultStyle)
      expect(x + size.left * em).toBeCloseTo(-(x + size.right * em))
      for (const dx of [size.left, size.right]) {
        for (const dy of [-size.ascent, size.descent]) {
          const distance = Math.hypot(x + dx * em, y + dy * em)
          expect(distance).toBeLessThanOrEqual(stock.diameter / 2 - stock.capInset + 1e-8)
        }
      }
    }
  })

  it('fits every corner of two or three cap lines, allowing extra room in the middle', () => {
    const middle = layout({ cap: ['A', '12345', 'B'] }).cap
    const top = layout({ cap: ['12345', 'A', 'B'] }).cap
    const two = layout({ cap: ['A', 'B', ''] }).cap
    expect(middle.points).toBeGreaterThan(top.points!)
    expect(two.points).toBeGreaterThan(middle.points!)
    for (const cap of [middle, top, two]) {
      const em = cap.points! * mmPerPoint
      for (const { text, x, y } of cap.lines) {
        const { left, right, ascent, descent } = measure(text, defaultStyle)
        for (const dx of [left, right]) {
          for (const dy of [-ascent, descent]) {
            expect(Math.hypot(x + dx * em, y + dy * em)).toBeLessThanOrEqual(stock.diameter / 2 - stock.capInset)
          }
        }
      }
    }
    const manual = layout({ cap: ['A', 'B', '12345'] }, {}, { points: middle.points }).cap
    expect(manual.issues).toMatchObject([{ field: 'Cap 3', code: 'clipped' }])
  })

  it('centers a lone cap line and preserves an intentional gap', () => {
    const lone = layout({ cap: ['', '', '007'] }).cap
    expect(lone.points).toBe(layout().cap.points)
    expect(lone.lines[0].y).toBeCloseTo(layout().cap.lines[0].y)
    const gap = layout({ cap: ['A', '', 'C'] }).cap
    const full = layout({ cap: ['A', 'B', 'C'] }).cap
    expect(gap.lines).toEqual([full.lines[0], full.lines[2]])
  })

  it('centers each tube line independently within the insets', () => {
    const { tube } = layout()
    for (const { text, x, y } of tube.lines) {
      const size = measure(text, defaultStyle)
      const em = tube.points! * mmPerPoint
      expect(x + size.left * em).toBeCloseTo(-(x + size.right * em))
      for (const dx of [size.left, size.right]) {
        expect(Math.abs(x + dx * em)).toBeLessThanOrEqual(stock.width / 2 - stock.tubeInset + 1e-8)
      }
      for (const dy of [-size.ascent, size.descent]) {
        expect(Math.abs(y + dy * em)).toBeLessThanOrEqual(stock.height / 2 - stock.tubeInset + 1e-8)
      }
    }
  })

  it('centers a single line, preserves interior gaps and accepts a blank piece', () => {
    const single = layout({ lines: ['', 'AB', ''], cap: ['', '', ''] })
    expect(single.cap).toEqual({ points: null, lines: [], issues: [] })
    expect(single.tube.points).toBe(12)
    expect(single.tube).toEqual(layout({ lines: ['AB', '', ''] }).tube)
    const gap = layout({ lines: ['A', '', 'B'] }).tube
    const full = layout({ lines: ['A', 'X', 'B'] }).tube
    expect(gap.lines).toEqual([full.lines[0], full.lines[2]])
  })

  it('keeps complete identifiers at very small sizes and identifies the limiting field', () => {
    const id = 'X'.repeat(4096)
    const { tube, cap } = layout({ lines: ['short', id, ''], cap: [id, '', ''] })
    expect(tube.lines[1].text).toBe(id)
    expect(cap.lines[0].text).toBe(id)
    expect(cap.points).toBeGreaterThan(0)
    expect(tube.issues).toMatchObject([{ row: 3, field: 'Line 2' }])
    expect(cap.issues).toMatchObject([{ row: 3, field: 'Cap 1' }])
  })

  it('honors manual sizes and distinguishes overflow from the readability warning', () => {
    const { tube, cap } = layout({ lines: ['a', '', 'w'.repeat(70)] }, { points: 5 }, { points: 22 })
    expect(tube.issues).toMatchObject([
      { field: 'Line 1', message: expect.stringContaining('below 6 pt') },
      { field: 'Line 3', message: expect.stringContaining('clipped') },
    ])
    expect(cap.points).toBe(22)
    expect(cap.issues[0]).toMatchObject({ field: 'Cap 1', message: expect.stringContaining('clipped') })
    expect(layout({}, {}, { points: 6 }).cap.issues).toEqual([])
  })
})

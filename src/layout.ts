import { textRuns, type TextRun } from './formatting'
import { capFields, tubeFields, type Emphasis, type Issue, type LabelRow, type Piece, type Styles, type TextStyle } from './model'

// All positions use millimeters relative to each piece's center. Gap and
// insets are preview estimates, independent of the physical roll feed.
export const stock = {
  width: 38.1, height: 12.7, diameter: 9.525,
  tubeCornerRadius: 3.175, // About ¼ of the tube height in the TEST 007 photo.
  gap: 0.7, tubeInset: 1, capInset: 0.75,
}
export const mmPerPoint = 25.4 / 72
export const minimumPoints = 6
export const defaultPoints = 12

// Bounds in em, relative to the left end of the alphabetic baseline.
export type Measure = (text: string, style: Emphasis) => {
  advance: number
  left: number
  right: number
  ascent: number
  descent: number
}

interface PositionedRun extends TextRun {
  x: number
  width: number
}

export interface PieceLayout {
  points: number | null
  lines: { text: string; x: number; y: number; runs: PositionedRun[] }[]
  issues: Issue[]
}

export function formatPoints(size: number) {
  return size < 0.1 ? '<0.1 pt' : `${Number(size.toFixed(1))} pt`
}

// Use the same underline bounds in measurement, SVG and the print raster.
export const underline = { offset: 0.13, thickness: 0.065 }

function measureLine(parts: TextRun[], measure: Measure) {
  let advance = 0, left = 0, right = 0, ascent = 0, descent = 0
  const runs = parts.map(part => {
    const size = measure(part.text, part)
    const x = advance
    advance += size.advance
    left = Math.min(left, x + size.left)
    right = Math.max(right, x + size.right, advance)
    ascent = Math.max(ascent, size.ascent)
    descent = Math.max(descent, size.descent, part.underline ? underline.offset + underline.thickness : 0)
    return { ...part, x, width: size.advance }
  })
  return { runs, left, right, ascent, descent }
}

function fit(row: LabelRow, piece: Piece, style: TextStyle, measure: Measure): PieceLayout {
  const circle = piece === 'cap'
  const width = stock.width - 2 * stock.tubeInset
  const height = stock.height - 2 * stock.tubeInset
  const diameter = stock.diameter - 2 * stock.capInset
  const fields = circle ? capFields : tubeFields
  const lines = (circle ? row.cap : row.lines)
    .map((text, i) => ({ text, i, field: fields[i] }))
    .filter(line => line.text.trim())
    .map(line => ({ ...line, ...measureLine(textRuns(line.text, style, row.formatting?.[line.field]), measure) }))
  if (!lines.length) return { points: null, lines: [], issues: [] }

  // Preserve intentional gaps between populated fields. A common baseline
  // pitch keeps lines separated, including descenders and accented glyphs.
  const step = Math.max(1.08,
    Math.max(...lines.map(line => line.ascent)) + Math.max(...lines.map(line => line.descent)) + 0.1)
  const top = Math.min(...lines.map(line => line.i * step - line.ascent))
  const bottom = Math.max(...lines.map(line => line.i * step + line.descent))
  const blockHeight = bottom - top
  const baseline = (i: number) => i * step - (top + bottom) / 2
  const limits = lines.map(line => {
    const span = line.right - line.left
    if (!circle) return Math.min(width / span, height / blockHeight)
    // Fit each line's farthest corner to the circle. A wide middle line
    // has more room than the same text near the top or bottom of the cap.
    const y = baseline(line.i)
    const extent = Math.max(line.ascent - y, y + line.descent)
    return (diameter / 2) / Math.hypot(span / 2, extent)
  })
  const maxEm = Math.min(...limits)
  const auto = Math.floor(maxEm / mmPerPoint * 10) / 10
  const points = style.points ?? Math.min(defaultPoints, auto || maxEm / mmPerPoint)
  const em = points * mmPerPoint
  const issues: Issue[] = []
  const positioned = lines.map((line, index) => {
    // Center the measured bounds, including any italic overhang.
    const origin = -(line.left + line.right) * em / 2
    const y = baseline(line.i) * em
    const issue = (code: 'clipped' | 'small', message: string) =>
      issues.push({ row: row.row, field: line.field, code, message })
    if (em > limits[index] + 1e-8) {
      issue('clipped', `Text may be clipped. Use Auto or reduce the size to ${formatPoints(auto)} or less.`)
    } else if (points < minimumPoints && (style.points !== null || limits[index] === maxEm)) {
      const tip = style.points !== null ? 'Try Auto or increase the size.'
        : circle ? 'Try fewer lines or shorter cap text.'
        : 'Consider moving part of the text to another line.'
      issue('small', `${formatPoints(points)} is below ${minimumPoints} pt. ${tip}`)
    }
    const runs = line.runs.map(run => ({ ...run, x: origin + run.x * em, width: run.width * em }))
    return { text: line.text, x: origin, y, runs }
  })
  return { points, lines: positioned, issues }
}

export function layoutPair(row: LabelRow, styles: Styles, measure: Measure) {
  return {
    tube: fit(row, 'tube', styles.tube, measure),
    cap: fit(row, 'cap', styles.cap, measure),
  }
}

export type PairLayout = ReturnType<typeof layoutPair>

import { stock, type PairLayout } from '../layout'
import type { LabelRow } from '../model'

// DTCR-6000 Mac template. Centers include the template's (350,100)
// twip offset once. These are starting guesses for direct USB, not
// measurements of the print head origin or the registration holes.
export const macRoll = {
  width: '22.225', pitch: '50.8',
  tubeX: '12.524', tubeY: '20.814', capX: '14.111', capY: '44.979',
}
export type Roll = typeof macRoll
export type Geometry = Record<keyof Roll, number>

// 91386000, tube first. Estimated from the physical TEST 007 print with
// macRoll. In the upright photo, right is +Y and down is −X. The liner
// dimensions are provisional until checked across multiple repeats.
export const andwinRoll: Roll = {
  width: '25.4', pitch: '60',
  tubeX: '12.7', tubeY: '23.3', capX: '13', capY: '49.6',
}

export function geometry(roll: Roll): Geometry {
  const page = {
    width: Number(roll.width), pitch: Number(roll.pitch),
    tubeX: Number(roll.tubeX), tubeY: Number(roll.tubeY),
    capX: Number(roll.capX), capY: Number(roll.capY),
  }
  if (!Object.values(page).every(Number.isFinite) || Object.values(roll).some(s => !s.trim())) {
    throw new Error('Enter a measurement in every roll field.')
  }
  const { width, pitch, tubeX, tubeY, capX, capY } = page
  if (width < 14 || width > 30 || pitch < 48 || pitch > 76.2) {
    throw new Error('Use a backing width of 14–30 mm and label spacing of 48–76.2 mm.')
  }
  const radius = stock.diameter / 2
  if (Math.min(tubeX, width - tubeX) < stock.height / 2 ||
      Math.min(tubeY, pitch - tubeY) < stock.width / 2 ||
      Math.min(capX, width - capX, capY, pitch - capY) < radius) {
    throw new Error('Keep both pieces inside one repeat. Check the centers and label spacing.')
  }
  if (capY - tubeY < stock.width / 2 + radius) {
    throw new Error('The cap must follow the tube without overlap. Check both Y positions.')
  }
  return page
}

export function checkLayout(row: LabelRow, layout: PairLayout) {
  if (!Number.isSafeInteger(row.copies) || row.copies < 1) throw new Error('Invalid copy count.')
  if (!layout.tube.lines.length && !layout.cap.lines.length) throw new Error('Add tube or cap text in the editor.')
  const issues = [...layout.tube.issues, ...layout.cap.issues]
  if (issues.some(issue => issue.code !== 'small')) {
    throw new Error('Text may be clipped. Use Auto or reduce the point size in the editor.')
  }
  return issues.length > 0
}

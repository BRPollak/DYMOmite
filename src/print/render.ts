import { layoutPair, mmPerPoint, stock, underline } from '../layout'
import { font, measure } from '../measure'
import { defaultStyle, type LabelRow, type Styles } from '../model'
import { dots, dotsPerMm, monochrome } from './raster'
import { checkLayout, geometry, type Roll } from './stock'

const sample: LabelRow = { row: 1, lines: ['TEST 007', '', ''], cap: ['007', '', ''], copies: 1 }
const sampleStyles: Styles = {
  tube: { ...defaultStyle, points: 10 }, cap: { ...defaultStyle, points: 9 },
}

export function renderProof(roll: Roll, current?: { row: LabelRow; styles: Styles }) {
  const { row, styles } = current ?? { row: sample, styles: sampleStyles }
  const page = geometry(roll)
  const layout = layoutPair(row, styles, measure)
  const small = checkLayout(row, layout)
  const canvas = document.createElement('canvas')
  const width = canvas.width = dots(page.width)
  const height = canvas.height = dots(page.pitch)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('This browser could not create the print proof.')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, width, height)
  ctx.fillStyle = 'black'
  ctx.textRendering = 'geometricPrecision'

  // The fixed quarter turn maps the upright pair to the tube-first roll feed.
  for (const piece of ['tube', 'cap'] as const) {
    const { lines, points } = layout[piece]
    if (!points) continue
    const tube = piece === 'tube'
    const cx = tube ? page.tubeX : page.capX
    const cy = tube ? page.tubeY : page.capY
    ctx.save()
    ctx.scale(dotsPerMm, dotsPerMm)
    ctx.translate(cx, cy)
    ctx.rotate(Math.PI / 2)
    const em = points * mmPerPoint
    for (const { runs, y } of lines) {
      for (const run of runs) {
        ctx.font = font(run, em)
        ctx.fillText(run.text, run.x, y)
        if (run.underline) {
          ctx.fillRect(run.x, y + underline.offset * em, run.width, underline.thickness * em)
        }
      }
    }
    if (!current) {
      // Paired registration ticks on the transverse centerline, sample only.
      const distance = tube ? 4.5 : 3.4
      for (const sign of [-1, 1]) ctx.fillRect(-0.1, sign * distance - 0.4, 0.2, 0.8)
    }
    ctx.restore()
  }

  const image = ctx.getImageData(0, 0, width, height)
  const bits = monochrome(image.data, width)
  // No clipping masks. Reject any unexpected ink outside the safe shapes,
  // allowing one dot for antialiasing, or a populated piece with no ink.
  let tubeInk = false, capInk = false
  const tolerance = 1 / dotsPerMm
  for (let i = 0; i < width * height; i++) {
    if (image.data[i * 4]) continue
    const x = (i % width + 0.5) / dotsPerMm
    const y = (Math.floor(i / width) + 0.5) / dotsPerMm
    if (Math.abs(x - page.tubeX) <= stock.height / 2 - stock.tubeInset + tolerance &&
        Math.abs(y - page.tubeY) <= stock.width / 2 - stock.tubeInset + tolerance) tubeInk = true
    else if (Math.hypot(x - page.capX, y - page.capY) <= stock.diameter / 2 - stock.capInset + tolerance) capInk = true
    else throw new Error('Ink falls outside the safe area. Reduce the text size in the editor.')
  }
  if ((layout.tube.points && !tubeInk) || (layout.cap.points && !capInk)) {
    throw new Error('Some text is too small to print. Increase the text size.')
  }
  ctx.putImageData(image, 0, 0)
  return { page, width, height, bits, image: canvas.toDataURL(), small }
}

export type Proof = ReturnType<typeof renderProof>

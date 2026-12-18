import type { Measure } from './layout'
import type { Emphasis } from './model'

// Use a large reference font for subpixel precision. Keep this browser
// adapter out of the geometry so the same layout can use native metrics.
const context = document.createElement('canvas').getContext('2d')!
const resolution = 256
context.textRendering = 'geometricPrecision'

export function font({ bold, italic }: Emphasis, size: number) {
  return `${italic ? 'italic' : 'normal'} ${bold ? 700 : 400} ${size}px Arial, sans-serif`
}

export const measure: Measure = (text, style) => {
  context.font = font(style, resolution)
  const box = context.measureText(text)
  return {
    advance: box.width / resolution,
    left: Math.min(0, -box.actualBoundingBoxLeft) / resolution,
    right: Math.max(box.width, box.actualBoundingBoxRight, 1) / resolution,
    ascent: Math.max(1, box.actualBoundingBoxAscent) / resolution,
    descent: Math.max(0, box.actualBoundingBoxDescent) / resolution,
  }
}

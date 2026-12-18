import { validCount, validPage } from '../src/print/raster'

// DYMO LabelWriter 450 Technical Reference, pp. 15–19. The browser
// supplies only fixed-size pages of pixels, never printer commands.
export function encodePair(width: number, raster: Uint8Array) {
  return encodeBatch(width, raster.length / Math.ceil(width / 8), 1, raster)
}

export function encodeBatch(width: number, height: number, pairs: number, raster: Uint8Array) {
  const stride = Math.ceil(width / 8)
  const pageBytes = height * stride
  if (!validCount(pairs) || !validPage(width, height) || raster.length !== pairs * pageBytes) {
    throw new Error('Invalid label count, roll dimensions or raster length.')
  }

  // ESC L bounds the registration search, including printed rows.
  // Allow ~2 mm beyond one pitch, regardless of the number of pairs.
  const limit = height + 24
  const esc = 0x1b
  const header = [
    esc, 0x68, esc, 0x65,             // 300 x 300 dpi, normal density
    esc, 0x4c, limit >> 8, limit & 255,
    esc, 0x42, 0, esc, 0x44, stride,  // zero tab, bytes per row
  ]
  const job = new Uint8Array(header.length + pairs * (height * (stride + 1) + 2))
  job.set(header)
  let at = header.length
  const padding = (1 << (stride * 8 - width)) - 1
  for (let pair = 0; pair < pairs; pair++) {
    const start = pair * pageBytes
    let end = start + pageBytes
    // Preserve leading rows exactly, leaving only the blank tail for the feed.
    while (end > start && !raster[end - 1]) end--
    if (end === start) throw new Error('A label is blank.')
    for (let offset = start; offset < end; offset += stride) {
      if (raster[offset + stride - 1] & padding) throw new Error('Ink extends beyond the page.')
      job[at++] = 0x16
      job.set(raster.subarray(offset, offset + stride), at)
      at += stride
    }
    job[at++] = esc
    job[at++] = pair + 1 < pairs ? 0x47 : 0x45 // short feed between pairs, one final tear-off
  }
  return job.subarray(0, at)
}

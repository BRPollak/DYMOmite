// Each pair is a complete 300 dpi page packed MSB first. A batch is a
// sequence of equal-size pages, including blank space at the end of each.
export const dotsPerMm = 300 / 25.4
export const dots = (mm: number) => Math.round(mm * dotsPerMm)
export const maxRasterBytes = 45 * 900
export const maxBatchPairs = 100
export const validCount = (count: number) => Number.isInteger(count) && count >= 1 && count <= maxBatchPairs
export const transferTimeout = (count: number) => 22_000 + (count - 1) * 5_000

export function validPage(width: number, height: number) {
  return Number.isInteger(width) && width >= dots(14) && width <= dots(30) &&
    Number.isInteger(height) && height >= dots(48) && height <= dots(76.2)
}

// Threshold in place so that the image shown for review contains exactly
// the same black dots that will be sent. Input is opaque black on white.
export function monochrome(rgba: Uint8ClampedArray, width: number) {
  const stride = Math.ceil(width / 8)
  const bits = new Uint8Array(stride * rgba.length / (4 * width))
  for (let i = 0; i < rgba.length; i += 4) {
    const x = (i / 4) % width
    const y = Math.floor(i / (4 * width))
    const ink = rgba[i] < 128
    if (ink) bits[y * stride + (x >> 3)] |= 0x80 >> (x & 7)
    rgba[i] = rgba[i + 1] = rgba[i + 2] = ink ? 0 : 255
  }
  return bits
}

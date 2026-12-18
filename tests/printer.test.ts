import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { describe, expect, it, vi } from 'vitest'
import { encodeBatch, encodePair } from '../server/encode'
import { printerHandler } from '../server/printer'
import { localUsb, UsbError, type Usb } from '../server/usb'
import { requestPrinter } from '../src/print/connect'
import { dots, maxRasterBytes, monochrome, validPage } from '../src/print/raster'
import { andwinRoll, geometry, macRoll } from '../src/print/stock'

const width = dots(22.225)
const height = dots(50.8)
const page = Buffer.alloc(33 * height)
page.set([0x1b, 0x45], 33) // Looks like a feed, but these bytes are pixels.
page[65] = 2 // Last visible pixel. The lowest bit is padding.
const lastPage = Buffer.alloc(page.length)
lastPage.set([0x1b, 0x47, 0x16]) // Also pixels, this time on the first row.
const threePairs = Buffer.concat([page, page, lastPage])

describe('300 dpi single-pair raster', () => {
  it('fits the corrected cap in one repeat and encodes the updated search limit', () => {
    const roll = geometry(andwinRoll)
    const old = geometry(macRoll)
    expect(dots(roll.capY) - dots(old.capY)).toBe(55)
    expect(dots(roll.capX) - dots(old.capX)).toBe(-13)
    expect(() => geometry({ ...andwinRoll, pitch: macRoll.pitch })).toThrow(/inside one repeat/)
    const data = new Uint8Array(38 * 709)
    data[dots(roll.capY) * 38 + 19] = 128
    const encoded = encodePair(dots(roll.width), data)
    expect([...encoded.slice(6, 8)]).toEqual([0x02, 0xdd]) // 709 rows + 24
    expect(encoded[13]).toBe(38)
    expect(encoded.length).toBe(16 + 587 * 39)
  })

  it('thresholds the proof in place and packs MSB first with fresh padding on each row', () => {
    const rgba = new Uint8ClampedArray(2 * 9 * 4).fill(255)
    for (const x of [0, 7, 8, 10]) rgba.fill(127, x * 4, x * 4 + 3)
    rgba.fill(128, 4, 7)
    expect([...monochrome(rgba, 9)]).toEqual([0x81, 0x80, 0x40, 0])
    expect([...rgba.slice(0, 8)]).toEqual([0, 0, 0, 255, 255, 255, 255, 255])
  })

  it('preserves leading rows, trims only the blank tail and emits one tear-off', () => {
    expect(width).toBe(263)
    expect([...encodePair(width, page)]).toEqual([
      0x1b, 0x68, 0x1b, 0x65, 0x1b, 0x4c, 0x02, 0x70, // 600 + 24 dots, big-endian
      0x1b, 0x42, 0, 0x1b, 0x44, 33,
      0x16, ...page.subarray(0, 33), 0x16, ...page.subarray(33, 66), 0x1b, 0x45,
    ])
  })

  it('rejects invalid dimensions, partial rows, blank pages and off-page ink', () => {
    expect(validPage(165, 567)).toBe(true)
    expect(validPage(354, 900)).toBe(true)
    for (const [w, h] of [[164, 600], [355, 600], [263.1, 600], [263, 566], [263, 901]]) {
      expect(validPage(w, h)).toBe(false)
    }
    expect(() => encodePair(width, page.subarray(1))).toThrow(/length/)
    expect(() => encodePair(width, Buffer.alloc(page.length))).toThrow(/blank/)
    const padded = Buffer.from(page)
    padded[32] = 1
    expect(() => encodePair(width, padded)).toThrow(/beyond/)
  })
})

describe('continuous batch raster', () => {
  it('keeps the first pair and its copy identical, trimming each page before its own feed', () => {
    const single = encodePair(width, page)
    expect(encodeBatch(width, height, 1, page)).toEqual(single)
    const rows = single.subarray(14, -2)
    expect([...encodeBatch(width, height, 3, threePairs)]).toEqual([
      ...single.subarray(0, 14),
      ...rows, 0x1b, 0x47,
      ...rows, 0x1b, 0x47,
      0x16, ...lastPage.subarray(0, 33), 0x1b, 0x45,
    ])
  })

  it('rejects invalid counts, inconsistent dimensions and incomplete or extra pages', () => {
    for (const count of [0, -1, 1.5, 101, NaN, Infinity]) {
      expect(() => encodeBatch(width, height, count, threePairs)).toThrow()
    }
    expect(() => encodeBatch(width, height, 101, Buffer.alloc(page.length * 101, page))).toThrow()
    expect(() => encodeBatch(width, height - 1, 3, threePairs)).toThrow()
    expect(() => encodeBatch(width, height, 3, threePairs.subarray(1))).toThrow()
    expect(() => encodeBatch(width, height, 2, threePairs)).toThrow()
  })

  const canCompile = process.platform === 'darwin' && spawnSync('/usr/bin/xcode-select', ['-p']).status === 0
  it.runIf(canCompile)('ends at each requested label with the exact shorter job and one tear-off', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'dymomite-abort-'))
    const usb = localUsb('tests/usb')
    try {
      const job = encodeBatch(width, height, 3, threePairs)
      for (const stopAt of [0, 1, 2, 3]) {
        const stop = new AbortController()
        const counts: number[] = []
        const path = join(dir, String(stopAt))
        if (!stopAt) stop.abort()
        const result = await usb.print(path, job, 3, {
          signal: stop.signal,
          progress(sent) {
            counts.push(sent)
            if (sent === stopAt) stop.abort()
          },
        })
        expect(result).toEqual(stopAt < 3 ? { stoppedAt: stopAt } : undefined)
        expect(counts).toEqual([1, 2].slice(0, stopAt))
        const expected = stopAt ? encodeBatch(width, height, stopAt, threePairs.subarray(0, stopAt * page.length)) : []
        expect(readFileSync(path)).toEqual(Buffer.from(expected))
      }
      // Span many USB packets and OS pipe buffers. A stop during the
      // longest allowed run must still finish only at a label boundary.
      const full = Buffer.alloc(100 * maxRasterBytes)
      for (let n = 1; n <= 100; n++) full[n * maxRasterBytes - 1] = 0x80
      const large = encodeBatch(354, 900, 100, full)
      const path = join(dir, 'large')
      const cancel = new AbortController()
      const sent: number[] = []
      expect(await usb.print(path, large, 100, {
        signal: cancel.signal,
        progress(n) {
          sent.push(n)
          if (n === 99) cancel.abort()
        },
      })).toEqual({ stoppedAt: 99 })
      expect(sent).toEqual(Array.from({ length: 99 }, (_, i) => i + 1))
      expect(readFileSync(path).equals(encodeBatch(354, 900, 99, full.subarray(0, 99 * maxRasterBytes)))).toBe(true)

      const stop = new AbortController()
      await expect(usb.print('fail-feed', job, 3, {
        signal: stop.signal, progress: () => stop.abort(),
      })).rejects.toMatchObject({ uncertain: true })
      const progress = vi.fn()
      await expect(usb.print(join(dir, 'invalid'), job.subarray(0, -1), 3, {
        signal: new AbortController().signal, progress,
      })).rejects.toMatchObject({ uncertain: false })
      expect(progress).not.toHaveBeenCalled()
    } finally {
      await usb.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }, 15_000)

  it.runIf(canCompile)('matches the Mac helper’s offline validator without opening USB', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dymomite-test-'))
    try {
      const binary = join(dir, 'dymo-usb')
      execFileSync('/usr/bin/clang', ['-std=c11', '-Wall', '-Wextra', '-Werror', 'scripts/dymo-usb.c',
        '-framework', 'CoreFoundation', '-framework', 'IOKit', '-o', binary])
      const validate = (input: Uint8Array, ...args: string[]) =>
        spawnSync(binary, ['validate', ...args], { input }).status
      const job = encodePair(width, page)
      expect(validate(job)).toBe(0)
      expect(validate(job, '1')).toBe(2)
      expect(validate(Buffer.concat([job, job]))).toBe(2)
      expect(validate(job.subarray(0, -1))).toBe(2)
      job[14] = 0x1b
      expect(validate(job)).toBe(2)

      const copies = encodeBatch(width, height, 2, threePairs.subarray(0, 2 * page.length))
      expect(validate(copies, '2')).toBe(0)
      const batch = encodeBatch(width, height, 3, threePairs)
      expect(validate(batch, '3')).toBe(0)
      expect(validate(batch, '03')).toBe(2)
      expect(validate(batch)).toBe(2)
      expect(validate(batch, '2')).toBe(2)
      expect(validate(batch, '4')).toBe(2)
      expect(validate(batch.subarray(0, -1), '3')).toBe(2)
      const earlyEnd = batch.slice()
      earlyEnd[job.length - 1] = 0x45
      expect(validate(earlyEnd, '3')).toBe(2)
      const missingTearOff = batch.slice()
      missingTearOff[batch.length - 1] = 0x47
      expect(validate(missingTearOff, '3')).toBe(2)

      // Exercise the full helper input capacity, including every row marker.
      const raster = Buffer.alloc(maxRasterBytes * 100)
      for (let i = 1; i <= 100; i++) raster[i * maxRasterBytes - 1] = 0x80
      const largest = encodeBatch(354, 900, 100, raster)
      expect(largest.length).toBe(14 + 100 * (900 * 46 + 2))
      expect(validate(largest, '100')).toBe(0)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  }, 15_000)
})

describe('printer status messages', () => {
  const proof = { page: geometry(macRoll), width, height, bits: new Uint8Array(page), image: '', small: false }
  async function streamReply(chunks: string[], onProgress = vi.fn()) {
    const body = new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(new TextEncoder().encode(chunk))
        controller.close()
      },
    })
    vi.stubGlobal('fetch', async () => new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } }))
    try {
      return await requestPrinter({ ticket: 'fake', proofs: [proof, proof, proof], batch: true, onProgress })
    } finally {
      vi.unstubAllGlobals()
    }
  }

  it('reads split and combined progress records until the stop is confirmed', async () => {
    const progress = vi.fn()
    const result = await streamReply(['{"prog', 'ress":0}\n{"progress":1}\n{"aborted":true,', '"pairs":1}\n'], progress)
    expect(progress.mock.calls).toEqual([[0], [1]])
    expect(result).toMatchObject({ stoppedAt: 1, tone: 'caution' })
  })

  it.each([
    '{"progress":1}\n',
    '{"progress":2}\n{"aborted":true,"pairs":2}\n',
    '{"aborted":true,"pairs":1}\n',
    '{"submitted":true,"pairs":3}\n',
    '{"uncertain":true,"error":"USB write failed"}\n',
  ])('does not treat incomplete or conflicting progress as a confirmed stop (%s)', async reply => {
    const result = await streamReply(['{"progress":0}\n', reply])
    expect(result.uncertain).toBe(true)
    expect(result.stoppedAt).toBeUndefined()
  })

  it.each([
    [0x18, 'Ready'],
    [0x38, 'Out of labels. Load a roll.'],
    [0x10, 'Printer error. Check for a jam.'],
    [0x08, 'Printer offline. Check power and USB.'],
  ] as const)('translates status %i and only enables printing when ready', async (status, text) => {
    vi.stubGlobal('fetch', async () => Response.json({ status, ticket: 'fake' }))
    try {
      const result = await requestPrinter()
      expect(result.text).toBe(text)
      expect(result.ticket).toBe(status === 0x18 ? 'fake' : undefined)
    } finally {
      vi.unstubAllGlobals()
    }
  })
})

// Exercise the actual middleware with in-memory HTTP bodies and a fake printer.
interface RequestOptions {
  ticket?: string
  body?: Buffer
  headers?: Record<string, string | undefined>
  remoteAddress?: string
  disconnected?: boolean
}

function editor() {
  const updates: number[] = []
  const status = vi.fn<Usb['status']>().mockResolvedValue({ id: '123', status: 0x18 })
  const print = vi.fn<Usb['print']>().mockResolvedValue(undefined)
  const handle = printerHandler({ status, print })
  async function post(url: string, options: RequestOptions = {}) {
    const { ticket, body = Buffer.alloc(0), headers, remoteAddress = '127.0.0.1' } = options
    const req = Object.assign(Readable.from([body]) as IncomingMessage, {
      url, method: 'POST', complete: true, setTimeout: vi.fn(), socket: { remoteAddress, localPort: 5173 },
      headers: {
        host: '127.0.0.1:5173', origin: 'http://127.0.0.1:5173', 'content-type': 'application/octet-stream',
        'content-length': String(body.length), 'x-dymo-width': String(width), 'x-dymo-ticket': ticket, ...headers,
      },
    })
    let code = 0
    let data: { ticket?: string; status?: number; submitted?: boolean; pairs?: number; error?: string; uncertain?: boolean } = {}
    const res = {
      destroyed: options.disconnected,
      writeHead(value: number) { code = value },
      write(json: string) { updates.push(JSON.parse(json).progress) },
      end(json: string) { data = JSON.parse(json) },
    } as ServerResponse
    await handle(req, res)
    return { code, ...data }
  }
  const send = (ticket?: string, body = page) => post('/print', { ticket, body })
  const batch = (ticket?: string, body = threePairs, headers: RequestOptions['headers'] = {}) =>
    post('/batch', { ticket, body, headers: { 'x-dymo-pairs': '3', 'x-dymo-height': String(height), ...headers } })
  return { post, send, batch, status, print, updates }
}

describe('local printer middleware', () => {
  const stream = { accept: 'application/x-ndjson' }
  it('only accepts a stop for the active batch and stays locked through the tear-off', async () => {
    const { post, batch, print, updates } = editor()
    const { ticket } = await post('/status')
    const abort = () => post('/abort', { ticket })
    expect((await abort()).code).toBe(409)
    let finish!: () => void
    const paused = new Promise<void>(resolve => { finish = resolve })
    print.mockImplementationOnce(async (_id, _job, _count, control) => {
      control!.progress(1)
      await paused
      control!.progress(2)
      if (control!.signal.aborted) return { stoppedAt: 2 }
    })
    const printing = batch(ticket, threePairs, stream)
    await vi.waitFor(() => expect(updates).toEqual([0, 1]))
    const signal = print.mock.calls[0][3]!.signal
    expect((await post('/abort', { ticket: 'other' })).code).toBe(409)
    expect((await post('/abort', { ticket, remoteAddress: '192.0.2.1' })).code).toBe(403)
    expect((await post('/abort', { ticket, body: page })).code).toBe(400)
    expect(signal.aborted).toBe(false)
    expect(await abort()).toEqual({ code: 202, stopping: true })
    expect(await abort()).toEqual({ code: 202, stopping: true })
    expect(signal.aborted).toBe(true)
    expect((await post('/status')).code).toBe(409)
    expect((await batch(ticket)).code).toBe(409)
    finish()
    expect(await printing).toEqual({ code: 200, aborted: true, pairs: 2 })
    expect(updates).toEqual([0, 1, 2])
    expect((await abort()).code).toBe(409)
    expect((await batch(ticket)).code).toBe(409)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('can cancel an upload before the helper starts', async () => {
    const { post, batch, print } = editor()
    const { ticket } = await post('/status')
    const printing = batch(ticket, threePairs, stream)
    expect((await post('/abort', { ticket })).code).toBe(202)
    expect(await printing).toEqual({ code: 200, aborted: true, pairs: 0 })
    expect(print).not.toHaveBeenCalled()
  })

  it('reports the actual outcome when a stop races the last write or the helper fails', async () => {
    const { post, batch, print } = editor()
    const { ticket } = await post('/status')
    print.mockImplementationOnce(async (_id, _job, _count, control) => {
      control!.progress(1)
      control!.progress(2)
      await post('/abort', { ticket })
    })
    expect(await batch(ticket, threePairs, stream)).toEqual({ code: 200, submitted: true, pairs: 3 })
    const next = await post('/status')
    print.mockRejectedValueOnce(new UsbError('Failed feed', true))
    expect(await batch(next.ticket, threePairs, stream)).toMatchObject({ uncertain: true })
    expect(print).toHaveBeenCalledTimes(2)
  })

  it('blocks foreign origins, hosts, network clients and oversized bodies before touching USB', async () => {
    const { post, status, print } = editor()
    for (const headers of [
      { origin: 'http://example.org' },
      { host: 'example.org:5173', origin: 'http://example.org:5173' },
      { 'content-type': 'text/plain' },
    ]) {
      expect((await post('/status', { headers })).code).toBe(403)
    }
    expect((await post('/status', { remoteAddress: '192.0.2.1' })).code).toBe(403)
    expect((await post('/print', { body: Buffer.alloc(maxRasterBytes + 1) })).code).toBe(400)
    expect(status).not.toHaveBeenCalled()
    expect(print).not.toHaveBeenCalled()
  })

  it('checks without printing, hides the registry ID and submits exactly once on a double click', async () => {
    const { post, send, print } = editor()
    const check = await post('/status')
    expect(check).toEqual({ code: 200, status: 0x18, ticket: expect.any(String) })
    expect(print).not.toHaveBeenCalled()
    const submit = () => send(check.ticket)
    const [first, second] = await Promise.all([submit(), submit()])
    expect(first).toEqual({ code: 200, submitted: true })
    expect(second.code).toBe(409)
    expect((await submit()).code).toBe(409)
    expect(print).toHaveBeenCalledExactlyOnceWith('123', encodePair(width, page))
  })

  it('submits all copies in one call and blocks stale, concurrent and replayed requests across routes', async () => {
    const { post, send, batch, print } = editor()
    const stale = await post('/status')
    const { ticket } = await post('/status')
    expect((await batch(stale.ticket)).code).toBe(409)
    const [first, second] = await Promise.all([batch(ticket), batch(ticket)])
    expect(first).toEqual({ code: 200, submitted: true, pairs: 3 })
    expect(second.code).toBe(409)
    expect((await batch(ticket)).code).toBe(409)
    expect((await send(ticket)).code).toBe(409)
    expect(print).toHaveBeenCalledExactlyOnceWith('123', encodeBatch(width, height, 3, threePairs), 3)
  })

  it.each([1, 100])('accepts a batch of %i pairs', async pairs => {
    const { post, batch, print } = editor()
    const { ticket } = await post('/status')
    const body = Buffer.alloc(page.length * pairs, page)
    expect(await batch(ticket, body, { 'x-dymo-pairs': String(pairs) })).toEqual({
      code: 200, submitted: true, pairs,
    })
    expect(print).toHaveBeenCalledExactlyOnceWith('123', encodeBatch(width, height, pairs, body), pairs)
  })

  it('rejects malformed batch metadata and any bad final page before sending even the first pair', async () => {
    const { post, batch, print } = editor()
    const check = async () => (await post('/status')).ticket
    for (const pairs of [undefined, '0', '03', '3.0', '3e0', '-3', '101']) {
      expect((await batch(await check(), threePairs, { 'x-dymo-pairs': pairs })).code).toBe(400)
    }
    expect((await post('/print', { ticket: await check(), body: page, headers: { 'x-dymo-pairs': '3' } })).code).toBe(400)
    expect((await batch(await check(), threePairs, { 'x-dymo-height': undefined })).code).toBe(400)
    expect((await batch(await check(), threePairs.subarray(0, -1))).code).toBe(400)
    expect((await batch(await check(), threePairs.subarray(0, -1), { 'content-length': String(threePairs.length) })).code).toBe(400)
    const offPage = Buffer.from(threePairs)
    offPage[offPage.length - 1] = 1
    expect((await batch(await check(), offPage)).code).toBe(400)
    const blankLast = Buffer.concat([page, page, Buffer.alloc(page.length)])
    expect((await batch(await check(), blankLast)).code).toBe(400)
    expect(print).not.toHaveBeenCalled()
  })

  it('never resubmits a batch after a lost reply', async () => {
    const { post, batch, print } = editor()
    const { ticket } = await post('/status')
    print.mockRejectedValueOnce(new UsbError('Reply lost', true))
    expect(await batch(ticket)).toMatchObject({ code: 503, uncertain: true })
    expect((await batch(ticket)).code).toBe(409)
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('rejects missing and stale tickets and uses only the last checked printer', async () => {
    const { post, send, print, status } = editor()
    const old = await post('/status')
    status.mockResolvedValueOnce({ id: '456', status: 0x18 })
    const current = await post('/status')
    expect((await send()).code).toBe(409)
    expect((await send(old.ticket)).code).toBe(409)
    expect((await send(current.ticket)).code).toBe(200)
    expect(print).toHaveBeenCalledExactlyOnceWith('456', encodePair(width, page))
  })

  it('abandons a disconnected upload and requires a fresh check before another submission', async () => {
    const { post, send, print } = editor()
    const { ticket } = await post('/status')
    await post('/print', { ticket, body: page, disconnected: true })
    expect((await send(ticket)).code).toBe(409)
    expect(print).not.toHaveBeenCalled()
  })

  it('expires a check after five minutes and withholds tickets on faults and disconnects', async () => {
    const { post, send, print, status } = editor()
    const { ticket } = await post('/status')
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 300_000)
    try {
      expect((await send(ticket)).code).toBe(409)
    } finally {
      clock.mockRestore()
    }
    for (const flags of [0x38, 0x08, 0x10]) {
      status.mockResolvedValueOnce({ id: '123', status: flags })
      expect(await post('/status')).toEqual({ code: 200, status: flags })
    }
    status.mockRejectedValueOnce(new UsbError('Disconnected'))
    expect(await post('/status')).toEqual({ code: 503, error: 'Disconnected', uncertain: false })
    expect(print).not.toHaveBeenCalled()
  })

  it('consumes approval on invalid rasters and never retries an uncertain transfer', async () => {
    const { post, send, print } = editor()
    const first = await post('/status')
    expect((await send(first.ticket, Buffer.alloc(page.length))).code).toBe(400)
    expect((await send(first.ticket)).code).toBe(409)
    expect(print).not.toHaveBeenCalled()
    const next = await post('/status')
    print.mockRejectedValueOnce(new UsbError('Lost reply', true))
    expect(await send(next.ticket)).toEqual({ code: 503, error: 'Lost reply', uncertain: true })
    expect((await send(next.ticket)).code).toBe(409)
    expect(print).toHaveBeenCalledTimes(1)
  })
})

import { randomUUID } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin, PreviewServer, ViteDevServer } from 'vite'
import { maxRasterBytes, validCount, validPage } from '../src/print/raster'
import { encodeBatch, encodePair } from './encode'
import { localUsb, UsbError, type Usb } from './usb'

function fromEditor(req: IncomingMessage) {
  const { host, origin } = req.headers
  const { remoteAddress, localPort } = req.socket
  return remoteAddress === '127.0.0.1' && !!localPort &&
    (host === '127.0.0.1:' + localPort || host === 'localhost:' + localPort) &&
    origin === 'http://' + host && req.method === 'POST' &&
    req.headers['content-type'] === 'application/octet-stream'
}

export function printerHandler(usb: Usb) {
  // Only the latest successful check can authorize one transfer. Never
  // expose the registry ID or accept a USB destination from the browser.
  let checked: { id: string; ticket: string; expires: number } | undefined
  let active: { ticket: string; stop: AbortController } | undefined
  let busy = false
  return async (req: IncomingMessage, res: ServerResponse) => {
    let streaming = false
    function reply(code: number, data: object) {
      if (!streaming) res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(data) + (streaming ? '\n' : ''))
    }
    if (!fromEditor(req)) return reply(403, { error: 'Use the local DYMOmite server on this Mac.' })
    // Only the owner of this transfer can interrupt it. Keep the printer
    // locked until the original request reports the final USB result.
    if (req.url === '/abort') {
      if (req.headers['content-length'] !== '0') return reply(400, { error: 'Expected an empty request.' })
      if (!active || req.headers['x-dymo-ticket'] !== active.ticket) {
        return reply(409, { error: 'No matching batch in progress.' })
      }
      active.stop.abort()
      return reply(202, { stopping: true })
    }
    if (busy) return reply(409, { error: 'Printer check or print job already in progress.' })
    const batch = req.url === '/batch'
    if (!batch && req.url !== '/status' && req.url !== '/print') return reply(404, { error: 'Unknown operation.' })
    const width = Number(req.headers['x-dymo-width'])
    const height = Number(req.headers['x-dymo-height'])
    const pairs = batch ? Number(req.headers['x-dymo-pairs']) : 1
    const length = Number(req.headers['content-length'])
    if (!validCount(pairs) || !Number.isSafeInteger(length) || length < 0 || length > maxRasterBytes * pairs ||
        (req.url === '/status' && length !== 0) ||
        (!batch && req.headers['x-dymo-pairs'] !== undefined) ||
        (batch && (req.headers['x-dymo-pairs'] !== String(pairs) || !validPage(width, height) ||
          req.headers['x-dymo-width'] !== String(width) || req.headers['x-dymo-height'] !== String(height) ||
          length !== Math.ceil(width / 8) * height * pairs))) {
      return reply(400, { error: 'Invalid print data. Review the roll settings.' })
    }

    busy = true
    let sending = false
    try {
      if (req.url === '/status') {
        checked = undefined
        const { id, status } = await usb.status()
        // USB GET_PORT_STATUS flags, distinct from the DYMO ESC A reply.
        if ((status & 0x38) === 0x18) {
          checked = { id, ticket: randomUUID(), expires: Date.now() + 5 * 60_000 }
        }
        return reply(200, { status, ticket: checked?.ticket })
      }
      if (!checked || req.headers['x-dymo-ticket'] !== checked.ticket || Date.now() >= checked.expires) {
        return reply(409, { error: 'Printer verification expired.' })
      }
      const { id, ticket } = checked
      checked = undefined
      if (batch && pairs > 1 && req.headers.accept === 'application/x-ndjson') {
        active = { ticket, stop: new AbortController() }
      }
      const chunks: Buffer[] = []
      req.setTimeout(5000, () => req.destroy())
      let received = 0
      for await (const chunk of req) {
        received += chunk.length
        if (received > length) return reply(400, { error: 'Unexpected print data.' })
        chunks.push(chunk)
      }
      req.setTimeout(0)
      if (!req.complete || res.destroyed) return
      if (received !== length) return reply(400, { error: 'Incomplete print data.' })
      let job
      try {
        const raster = Buffer.concat(chunks)
        job = batch ? encodeBatch(width, height, pairs, raster) : encodePair(width, raster)
      } catch {
        return reply(400, { error: 'Invalid or blank label. Review the roll settings and text.' })
      }
      if (active) {
        if (active.stop.signal.aborted) return reply(200, { aborted: true, pairs: 0 })
        const progress = (sent: number) => {
          if (!res.destroyed) res.write(JSON.stringify({ progress: sent }) + '\n')
        }
        streaming = true
        res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'Cache-Control': 'no-store' })
        progress(0)
        sending = true
        const result = await usb.print(id, job, pairs, { signal: active.stop.signal, progress })
        if (result) return reply(200, { aborted: true, pairs: result.stoppedAt })
        return reply(200, { submitted: true, pairs })
      }
      sending = true
      if (batch) {
        await usb.print(id, job, pairs)
        return reply(200, { submitted: true, pairs })
      }
      await usb.print(id, job)
      reply(200, { submitted: true })
    } catch (error) {
      if (error instanceof UsbError) reply(503, { error: error.message, uncertain: error.uncertain })
      else reply(503, { error: 'USB helper unavailable.', uncertain: sending })
    } finally {
      active = undefined
      busy = false
    }
  }
}

export function printerPlugin(): Plugin {
  function attach(server: ViteDevServer | PreviewServer) {
    const usb = localUsb(server.config.root)
    server.middlewares.use('/api/dymo', printerHandler(usb))
    server.httpServer?.once('close', () => void usb.close())
  }
  return {
    name: 'dymomite-usb',
    configureServer: attach,
    configurePreviewServer: attach,
  }
}

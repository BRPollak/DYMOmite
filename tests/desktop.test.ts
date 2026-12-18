import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { startServer } from '../desktop/server'
import { dots } from '../src/print/raster'

describe('installed desktop server', () => {
  it('serves the template only to this session and keeps the printer behind origin and ticket checks', async () => {
    const usb = { status: vi.fn(async () => ({ status: 0x18, id: '12' })), print: vi.fn(async () => {}) }
    const local = await startServer('public', usb)
    try {
      const headers = { 'X-DYMOmite-Session': local.key }
      const get = (path: string) => fetch(local.origin + path, { headers })
      const template = '/DYMOmite-template.xlsx'
      expect((await fetch(local.origin + template)).status).toBe(403)
      const file = await get(template)
      expect(file.headers.get('Content-Security-Policy')).toContain("frame-ancestors 'none'")
      expect(Buffer.from(await file.arrayBuffer())).toEqual(readFileSync('public' + template))
      expect((await get('/package.json')).status).toBe(404)
      const url = local.origin + '/api/dymo/status'
      const options = { method: 'POST', headers: { Origin: local.origin, 'Content-Type': 'application/octet-stream' } }
      expect((await fetch(url, options)).status).toBe(403)
      const auth = { ...options.headers, ...headers }
      expect((await fetch(url, { ...options, headers: { ...auth, Origin: 'https://example.org' } })).status).toBe(403)
      expect(usb.status).not.toHaveBeenCalled()
      const result = await fetch(url, { ...options, headers: auth })
      const { ticket, status, id } = await result.json()
      expect(status).toBe(0x18)
      expect(id).toBeUndefined()
      expect(ticket).toBeTruthy()
      expect(usb.print).not.toHaveBeenCalled()
      const width = dots(25.4)
      const body = new Uint8Array(Math.ceil(width / 8) * dots(60))
      body[300] = 1
      const print = () => fetch(local.origin + '/api/dymo/print', {
        method: 'POST', headers: { ...auth, 'X-Dymo-Width': String(width), 'X-Dymo-Ticket': ticket }, body,
      })
      usb.print.mockImplementationOnce(async () => { expect(local.printing()).toBe(true) })
      expect((await print()).status).toBe(200)
      expect(local.printing()).toBe(false)
      expect((await print()).status).toBe(409)
      expect(usb.print).toHaveBeenCalledTimes(1)
    } finally { local.close() }
  })
})

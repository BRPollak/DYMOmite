import { randomBytes } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { extname, join } from 'node:path'
import { printerHandler } from '../server/printer'
import type { Usb } from '../server/usb'

const types: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

export async function startServer(root: string, usb: Usb) {
  const key = randomBytes(32).toString('hex')
  const assets = new Set(readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter(file => Object.hasOwn(types, extname(file))))
  let printing = false
  const printer = printerHandler({
    status: () => usb.status(),
    async print(...args) {
      printing = true
      try { return await usb.print(...args) }
      finally { printing = false }
    },
  })
  // The key is injected by the main process into requests for this origin only.
  // A different browser or a second local client cannot use this print service.
  const server = createServer(async (req, res) => {
    const reject = (code: number) => { res.writeHead(code).end() }
    if (req.headers.host !== '127.0.0.1:' + req.socket.localPort ||
        req.headers['x-dymomite-session'] !== key) return reject(403)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    const path = req.url ?? ''
    if (path.startsWith('/api/dymo/')) {
      req.url = path.slice('/api/dymo'.length)
      return printer(req, res)
    }
    const file = path === '/' ? 'index.html' : path.slice(1)
    if (req.method !== 'GET' || !path.startsWith('/') || !assets.has(file)) return reject(404)
    try {
      const data = await readFile(join(root, file))
      res.writeHead(200, { 'Content-Type': types[extname(file)] }).end(data)
    } catch { reject(500) }
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve() })
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Missing local port')
  return {
    origin: 'http://127.0.0.1:' + address.port, key,
    printing: () => printing,
    close() { server.close(); server.closeAllConnections() },
  }
}

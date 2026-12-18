import type { Proof } from './render'
import { pairCount } from './plan'
import { transferTimeout, validCount, validPage } from './raster'

export interface PrinterState {
  text: string
  ticket?: string
  tone?: 'ok' | 'caution'
  stoppedAt?: number
  uncertain?: boolean
}

const unavailable = 'USB check unavailable. Reconnect the printer. If the problem continues, quit and reopen DYMOmite.'
const uncertain = 'Print outcome unknown. Check the output before reopening the review.'
const batchUncertain = 'Batch outcome unknown. Check which labels printed before reopening the review.'

interface PrintRequest {
  ticket: string
  proofs: readonly Proof[]
  batch: boolean
  onProgress?: (sent: number) => void
}

function payload({ proofs, batch, ticket }: PrintRequest) {
  const count = proofs.length
  if (!validCount(count) || (!batch && count !== 1)) return
  const { width, height } = proofs[0]
  const size = Math.ceil(width / 8) * height
  if (!validPage(width, height) || proofs.some(p =>
    p.width !== width || p.height !== height || p.bits.length !== size)) return

  const body = new Uint8Array(size * count)
  proofs.forEach((proof, i) => body.set(proof.bits, i * size))
  return {
    body,
    headers: {
      'X-Dymo-Ticket': ticket, 'X-Dymo-Width': String(width),
      ...(batch && { 'X-Dymo-Height': String(height), 'X-Dymo-Pairs': String(count) }),
    },
  }
}

// A stop acknowledgement only means the request reached the server.
// Keep reading the original response for the actual count and outcome.
export async function abortBatch(ticket: string) {
  try {
    const response = await fetch('/api/dymo/abort', {
      method: 'POST', mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/octet-stream', 'X-Dymo-Ticket': ticket },
    })
    return response.ok && (await response.json()).stopping === true
  } catch {
    return false
  }
}

async function readBatch(response: Response, count: number, onProgress: (sent: number) => void) {
  const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader()
  let pending = ''
  let last = -1
  let result
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    const lines = (pending + value).split('\n')
    pending = lines.pop()!
    for (const line of lines) {
      const data = JSON.parse(line)
      if (result) throw new Error('Unexpected data after batch result.')
      if ('progress' in data) {
        if (data.progress !== last + 1 || data.progress >= count) throw new Error('Invalid batch progress.')
        last = data.progress
        onProgress(last)
      } else {
        result = data
      }
    }
  }
  if (pending || !result || (result.aborted && result.pairs !== last) ||
      (result.submitted && last !== count - 1)) throw new Error('Incomplete batch reply.')
  return result
}

// A lost response can follow a successful submission. Never retry.
export async function requestPrinter(print?: PrintRequest): Promise<PrinterState> {
  const failure: PrinterState = {
    text: print?.batch ? batchUncertain : print ? uncertain : unavailable, tone: 'caution', uncertain: !!print,
  }
  try {
    const dataToSend = print && payload(print)
    if (print && !dataToSend) return { text: 'Invalid print data. Review the proofs again.', tone: 'caution' }
    const count = print?.proofs.length ?? 1
    const progress = print?.batch && count > 1 && print.onProgress
    const response = await fetch('/api/dymo/' + (print?.batch ? 'batch' : print ? 'print' : 'status'), {
      method: 'POST', mode: 'same-origin', redirect: 'error',
      signal: AbortSignal.timeout(transferTimeout(count) + 8000),
      headers: {
        'Content-Type': 'application/octet-stream',
        ...(progress && { Accept: 'application/x-ndjson' }),
        ...dataToSend?.headers,
      },
      body: dataToSend?.body,
    })
    const data = progress && response.headers.get('Content-Type')?.startsWith('application/x-ndjson') ?
      await readBatch(response, count, progress) : await response.json()
    if (data.uncertain) return failure
    if (!response.ok || data.error) return typeof data.error === 'string' ? { text: data.error, tone: 'caution' } : failure
    if (print) {
      if (data.aborted !== undefined) {
        if (!progress || data.aborted !== true || data.submitted !== undefined ||
            !Number.isInteger(data.pairs) || data.pairs < 0 || data.pairs >= count) return failure
        return { text: 'Batch stopped. Check the strip before printing again.', stoppedAt: data.pairs, tone: 'caution' }
      }
      if (data.submitted !== true || (print.batch && data.pairs !== count)) return failure
      return {
        text: print.batch ? 'Submitted ' + pairCount(count) + '. Check the strip before tearing.' :
          'Submitted one label. Check the alignment.',
        tone: 'ok',
      }
    }
    const { ticket, status } = data
    if (!Number.isInteger(status) || status < 0 || status > 255) return failure
    if (status & 0x20) return { text: 'Out of labels. Load a roll.', tone: 'caution' }
    if (!(status & 0x08)) return { text: 'Printer error. Check for a jam.', tone: 'caution' }
    if (!(status & 0x10)) return { text: 'Printer offline. Check power and USB.', tone: 'caution' }
    if (typeof ticket !== 'string' || !ticket) return failure
    return { text: 'Ready', ticket, tone: 'ok' }
  } catch {
    return failure
  }
}

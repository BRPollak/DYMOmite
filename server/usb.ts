import { execFile } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { transferTimeout } from '../src/print/raster'

export interface BatchControl {
  signal: AbortSignal
  progress: (sent: number) => void
}

export interface Usb {
  status(): Promise<{ id: string; status: number }>
  print(id: string, job: Uint8Array, pairs?: number, control?: BatchControl): Promise<void | { stoppedAt: number }>
}

export class UsbError extends Error {
  constructor(message: string, readonly uncertain = false) { super(message) }
}

// Compile lazily so the editor and offline proof work on any platform.
// Use a private directory rather than executing a predictable file in /tmp.
export function localUsb(root: string) {
  let directory: string | undefined
  async function prepare() {
    if (process.platform !== 'darwin') throw new UsbError('USB printing requires a Mac.')
    if (!directory) {
      const path = await mkdtemp(join(tmpdir(), 'dymomite-'))
      try {
        await promisify(execFile)('/usr/bin/clang', [
          '-std=c11', '-Wall', '-Wextra', join(root, 'scripts/dymo-usb.c'),
          '-framework', 'CoreFoundation', '-framework', 'IOKit', '-o', join(path, 'dymo-usb'),
        ], { timeout: 15000 })
        directory = path
      } catch {
        await rm(path, { recursive: true, force: true })
        throw new UsbError('Could not build the USB helper. Check Apple Command Line Tools and restart the server.')
      }
    }
    return join(directory, 'dymo-usb')
  }

  return {
    ...usbAdapter(prepare),
    async close() {
      if (directory) await rm(directory, { recursive: true, force: true })
    },
  }
}

// The installed application always uses the bundled, precompiled executable.
export function packagedUsb(executable: string): Usb {
  return usbAdapter(async () => executable)
}

function usbAdapter(prepare: () => Promise<string>): Usb {
  async function run(args: string[], input?: Uint8Array, pairs = 1, control?: BatchControl) {
    const executable = await prepare()
    return new Promise<{ stdout: string; stoppedAt?: number }>((resolve, reject) => {
      let next = 0
      let stoppedAt: number | undefined
      const child = execFile(executable, args, { timeout: transferTimeout(pairs), maxBuffer: 4096 }, (error, stdout, stderr) => {
        if (!error) {
          if (control && stdout !== '?'.repeat(stoppedAt === undefined ? pairs : stoppedAt + 1)) {
            return reject(new UsbError('Unexpected batch progress.', true))
          }
          return resolve({ stdout, stoppedAt })
        }
        if (error.code === 1 || error.code === 2) {
          reject(new UsbError(stderr.trim() || 'Check the printer and USB cable.'))
        } else {
          reject(new UsbError('Lost contact with the USB helper.', !!input))
        }
      })
      // A helper that exits early can close the pipe. Its exit status
      // determines whether a transfer may have occurred.
      child.stdin?.on('error', () => {})
      if (!control) {
        child.stdin?.end(input)
        return
      }
      // The helper waits for a reply before each label. Stop through the
      // same session so the helper can finish the strip and report errors.
      child.stdout?.on('data', chunk => {
        if (String(chunk) !== '?' || next >= pairs || stoppedAt !== undefined) {
          child.stdin?.end()
          return
        }
        if (next) control.progress(next)
        if (control.signal.aborted) {
          stoppedAt = next
          child.stdin?.end('N')
        } else {
          next++
          child.stdin?.write('Y')
        }
      })
      child.stdin?.write(input!)
    })
  }

  return {
    async status() {
      const { stdout } = await run(['status'])
      const { id, status } = JSON.parse(stdout)
      if (typeof id !== 'string' || !/^\d{1,20}$/.test(id) ||
          !Number.isInteger(status) || status < 0 || status > 255) {
        throw new UsbError('Unexpected USB status reply.')
      }
      return { id, status }
    },
    async print(id: string, job: Uint8Array, pairs = 1, control?: BatchControl) {
      if (control && pairs > 1) {
        const { stoppedAt } = await run(['batch', id, String(pairs), String(job.length)], job, pairs, control)
        if (stoppedAt !== undefined) return { stoppedAt }
        return
      }
      await run(pairs === 1 ? ['print', id] : ['print', id, String(pairs)], job, pairs)
    },
  }
}

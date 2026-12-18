import { readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { validateRoll } from '../src/print/settings'

export function calibration(directory: string) {
  const path = join(directory, 'roll.json')
  return {
    load() {
      try { return validateRoll(JSON.parse(readFileSync(path, 'utf8'))) }
      catch { return null }
    },
    save(data: unknown) {
      try {
        const roll = validateRoll(data)
        writeFileSync(path + '.tmp', JSON.stringify(roll), { mode: 0o600 })
        renameSync(path + '.tmp', path)
        return true
      } catch { return false }
    },
  }
}

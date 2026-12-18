import { andwinRoll, geometry, type Roll } from './stock'

declare global {
  interface Window {
    dymomite?: {
      loadRoll: () => Roll | null
      saveRoll: (roll: Roll) => boolean
    }
  }
}

// Only persist the six validated measurements. Never serialize a draft,
// workbook, printer ticket or other data alongside the calibration.
export function validateRoll(data: unknown): Roll {
  if (!data || typeof data !== 'object') throw new Error('Missing calibration')
  const roll = { ...andwinRoll }
  for (const key of Object.keys(roll) as (keyof Roll)[]) {
    const value = (data as Roll)[key]
    if (typeof value !== 'string' || !value.trim()) throw new Error('Invalid measurement')
    roll[key] = String(Number(value))
  }
  geometry(roll)
  return roll
}

const key = 'dymomite.roll.v1'
export function loadRoll() {
  try {
    const saved = window.dymomite ? window.dymomite.loadRoll() : JSON.parse(localStorage.getItem(key) ?? 'null')
    return saved ? validateRoll(saved) : andwinRoll
  } catch {
    return andwinRoll
  }
}

export function saveRoll(draft: Roll) {
  try {
    const roll = validateRoll(draft)
    if (window.dymomite) return window.dymomite.saveRoll(roll)
    localStorage.setItem(key, JSON.stringify(roll))
    return true
  } catch {
    return false
  }
}

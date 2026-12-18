import { capFields, pieceFor, tubeFields, type Emphasis, type FieldName, type LabelRow, type Mark, type Piece } from './model'

export interface TextRun extends Emphasis {
  text: string
}

export interface SelectionRange {
  field: FieldName
  start: number
  end: number
}

export function textRuns(text: string, style: Emphasis, overrides?: Partial<Emphasis>[]) {
  if (!overrides?.length) {
    const { bold, italic, underline } = style
    return [{ text, bold, italic, underline }]
  }
  const runs: TextRun[] = []
  for (let i = 0; i < text.length; i++) {
    const { bold, italic, underline } = { ...style, ...overrides[i] }
    const last = runs.at(-1)
    if (last && last.bold === bold && last.italic === italic && last.underline === underline) {
      last.text += text[i]
    } else {
      runs.push({ text: text[i], bold, italic, underline })
    }
  }
  return runs
}

export function isApplied(row: LabelRow, style: Emphasis, mark: Mark, selection?: SelectionRange) {
  if (!selection) return style[mark]
  const { field, start, end } = selection
  const overrides = row.formatting?.[field]
  for (let i = start; i < end; i++) {
    if (!(overrides?.[i]?.[mark] ?? style[mark])) return false
  }
  return true
}

export function formatSelection(row: LabelRow, selection: SelectionRange, mark: Mark, value: boolean) {
  const { field, start, end } = selection
  const chars = row.formatting?.[field]?.slice() ?? []
  while (chars.length < start) chars.push({})
  for (let i = start; i < end; i++) chars[i] = { ...chars[i], [mark]: value }
  return { ...row, formatting: { ...row.formatting, [field]: chars } }
}

// Whole-piece formatting replaces only the corresponding mark, including
// exceptions in other rows. Clearing a piece removes all its overrides.
export function clearFormatting(row: LabelRow, piece: Piece, mark?: Mark): LabelRow {
  if (!row.formatting) return row
  const formatting = { ...row.formatting }
  const fields = piece === 'cap' ? capFields : tubeFields
  for (const field of fields) {
    const chars = formatting[field]
    if (!chars) continue
    if (!mark) {
      delete formatting[field]
      continue
    }
    formatting[field] = chars.map(char => {
      const next = { ...char }
      delete next[mark]
      return next
    })
  }
  return { ...row, formatting }
}

// Anchor the unchanged suffix at the new caret so edits to repeated digits
// (e.g. the second zero in 007) keep the right characters formatted.
export function editField(row: LabelRow, field: FieldName, text: string, caret: number): LabelRow {
  const cap = pieceFor(field) === 'cap'
  const key = cap ? 'cap' : 'lines'
  const fields: readonly FieldName[] = cap ? capFields : tubeFields
  const index = fields.indexOf(field)
  const old = row[key][index]
  const next: LabelRow = { ...row, [key]: [...row[key]] }
  next[key][index] = text
  const chars = row.formatting?.[field]
  if (!chars?.length || old === text) return next
  let suffix = 0
  while (suffix < text.length - caret && suffix < old.length &&
    old.at(-1 - suffix) === text.at(-1 - suffix)) suffix++
  let start = 0
  while (start < old.length - suffix && start < caret && old[start] === text[start]) start++
  const removed = old.length - suffix - start
  const inherited = chars[removed ? start : Math.max(0, start - 1)] ?? {}
  const inserted = Array(text.length - suffix - start).fill(inherited)
  const prefix = chars.slice(0, start)
  while (prefix.length < start) prefix.push({})
  next.formatting = { ...row.formatting, [field]: prefix.concat(inserted, chars.slice(start + removed)) }
  return next
}

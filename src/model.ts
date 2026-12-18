export const tubeFields = ['Line 1', 'Line 2', 'Line 3'] as const
export const capFields = ['Cap 1', 'Cap 2', 'Cap 3'] as const
export const textFields = [...tubeFields, ...capFields] as const
export type FieldName = typeof textFields[number]
type Lines = [string, string, string]

// Examples are only for the editor and live preview, never the active row.
export const placeholders: Pick<LabelRow, 'lines' | 'cap'> = {
  lines: ['pXXX###', 'Prep A', 'XXX'],
  cap: ['###', 'A', 'XXX'],
}

export function pieceFor(field: FieldName): Piece {
  return capFields.some(name => name === field) ? 'cap' : 'tube'
}

export interface LabelRow {
  row: number
  lines: Lines
  cap: Lines
  copies: number
  // Only edited fields need overrides. Offsets match DOM text selections (UTF-16).
  formatting?: Partial<Record<FieldName, Partial<Emphasis>[]>>
}

export interface Issue {
  row: number
  field: string
  message: string
  code?: 'clipped' | 'small' | 'blank'
}

export function hasLabelText(lines: Lines, cap: Lines) {
  return lines.some(line => line.trim()) || cap.some(line => line.trim())
}

export function emptyRows(first: number, last: number): Issue {
  const message = first === last ? 'Empty row. Fill it in or delete it in Excel.' :
    `Rows ${first}–${last} are empty. Fill them in or delete them in Excel.`
  return { row: first, field: 'Labels', code: 'blank', message }
}

export type Piece = 'tube' | 'cap'
export type Mark = 'bold' | 'italic' | 'underline'
export type Emphasis = Record<Mark, boolean>

export interface TextStyle extends Emphasis {
  points: number | null
}

export type Styles = Record<Piece, TextStyle>

export const defaultStyle: TextStyle = {
  bold: false,
  italic: false,
  underline: false,
  points: null,
}

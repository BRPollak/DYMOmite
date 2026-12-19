import { useEffect, useRef, useState } from 'react'
import { Bold, Circle, Eraser, Info, Italic, RectangleHorizontal, Underline } from 'lucide-react'
import { defaultPoints, type PieceLayout } from './layout'
import { clearFormatting, editField, formatSelection, isApplied, type SelectionRange } from './formatting'
import { capFields, pieceFor, placeholders, tubeFields, type LabelRow, type Mark, type Piece, type Styles, type TextStyle } from './model'
import { selectedText, TextField } from './TextField'

const marks = { bold: Bold, italic: Italic, underline: Underline }
const batchHint = 'Selected text changes only in this row. Whole-label settings apply to all rows.'

interface FormatProps {
  name: string
  style: TextStyle
  layout: PieceLayout
  pressed: (mark: Mark) => boolean
  onToggle: (mark: Mark) => void
  onStyle: (change: Partial<TextStyle>) => void
}

function Format({ name, style, layout, pressed, onToggle, onStyle }: FormatProps) {
  const [draft, setDraft] = useState<string | null>(null)
  const original = useRef(style.points)
  const points = style.points ?? layout.points ?? defaultPoints
  const auto = style.points === null
  const invalid = draft !== null && !(Number(draft) >= 0.1 && Number(draft) <= 144)
  function updateSize(value: string) {
    setDraft(value)
    if (Number(value) >= 0.1 && Number(value) <= 144) onStyle({ points: Number(value) })
  }
  return <>
    <div className="format row">
      <div className="group row" role="group" aria-label={name + ' text formatting'}>
        {(Object.keys(marks) as Mark[]).map(mark => {
          const Icon = marks[mark]
          return <button key={mark} className="ctrl" aria-label={name + ' ' + mark}
            title={mark[0].toUpperCase() + mark.slice(1) + ' selected text or whole label'}
            aria-pressed={pressed(mark)} onMouseDown={event => event.preventDefault()}
            onClick={() => onToggle(mark)}><Icon size={17} /></button>
        })}
      </div>
      <div className="size-control row" role="group" aria-label={name + ' text size'}>
        <button className="ctrl auto" aria-label={name + ' automatic size'} aria-pressed={auto}
          title="Fit automatically up to 12 pt" onClick={() => onStyle({ points: auto ? Math.max(0.1, points) : null })}>
          Auto
        </button>
        <label className="point-size row">
          <input type="number" min="0.1" max="144" step="any" aria-label={name + ' point size'}
            value={draft ?? (points < 0.1 ? '' : points)} placeholder="<0.1"
            aria-invalid={invalid} title="Enter a point size to override Auto"
            onChange={event => updateSize(event.target.value)}
            onFocus={event => { original.current = style.points; event.currentTarget.select() }}
            onBlur={() => {
              if (invalid) onStyle({ points: original.current })
              setDraft(null)
            }}
            onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
          pt
        </label>
      </div>
    </div>
    {invalid && <p className="warning">Enter a size from 0.1 to 144 pt.</p>}
  </>
}

interface EditorProps {
  locked: boolean
  row: LabelRow
  styles: Styles
  layout: Record<Piece, PieceLayout>
  onEdit: (row: LabelRow) => void
  onStyle: (piece: Piece, change: Partial<TextStyle>, mark?: Mark) => void
  batch: boolean
  showExamples: boolean
}

export function Editor({ row, styles, layout, onEdit, onStyle, batch, showExamples, locked }: EditorProps) {
  const [selection, setSelection] = useState<SelectionRange>()
  useEffect(() => {
    const update = () => setSelection(selectedText())
    document.addEventListener('selectionchange', update)
    return () => document.removeEventListener('selectionchange', update)
  }, [])
  return <aside className="panel editor" aria-label="Label editor" inert={locked}>
    {batch && <div className="editing" title={batchHint}>
      <strong>Editing row {row.row} · {row.copies} {row.copies === 1 ? 'copy' : 'copies'}</strong>
      <span>{batchHint}</span>
    </div>}
    {(['tube', 'cap'] as const).map(piece => {
      const tube = piece === 'tube'
      const name = tube ? 'Tube' : 'Cap'
      const fields = tube ? tubeFields : capFields
      const values = tube ? row.lines : row.cap
      const { issues } = layout[piece]
      const style = styles[piece]
      function forPiece(range?: SelectionRange) {
        return range && pieceFor(range.field) === piece ? range : undefined
      }
      function toggle(mark: Mark) {
        const current = selectedText()
        setSelection(current)
        const range = forPiece(current)
        const value = !isApplied(row, style, mark, range)
        if (range) onEdit(formatSelection(row, range, mark, value))
        else onStyle(piece, { [mark]: value }, mark)
      }
      return <section className="piece" aria-label={name + ' label'} key={piece}>
        <div className="row section-head">
          <h2>{tube ? <RectangleHorizontal /> : <Circle />}{name} label</h2>
          <button className="link-button" disabled={values.every(value => !value)}
            aria-label={'Clear ' + piece + ' text'}
            onClick={() => {
              const cleared = clearFormatting(row, piece)
              onEdit(tube ? { ...cleared, lines: ['', '', ''] } : { ...cleared, cap: ['', '', ''] })
            }}>
            <Eraser size={14} />Clear
          </button>
        </div>
        <div className="fields">
          {fields.map((field, index) => {
            const problem = issues.some(issue => issue.field === field)
            return <TextField key={field} field={field} text={values[index]} problem={problem}
              placeholder={showExamples ? (tube ? placeholders.lines : placeholders.cap)[index] : undefined}
              style={style} formatting={row.formatting?.[field]} onToggle={toggle}
              onEdit={(value, caret) => onEdit(editField(row, field, value, caret))} />
          })}
        </div>
        <Format name={name} layout={layout[piece]} style={style} onToggle={toggle}
          pressed={mark => isApplied(row, style, mark, forPiece(selection))}
          onStyle={change => onStyle(piece, change)} />
        {!tube && <p className="cap-note" id="cap-note">
          <Info size={15} />Cap labels with multiple lines or more than 7 characters on any line may not print clearly.
        </p>}
      </section>
    })}
  </aside>
}

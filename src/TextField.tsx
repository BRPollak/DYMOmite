import { useLayoutEffect, useRef, useState } from 'react'
import { textRuns, type SelectionRange } from './formatting'
import { pieceFor, type Emphasis, type FieldName, type Mark } from './model'

function offsets(root: HTMLElement) {
  const selection = window.getSelection()
  if (!selection || !root.contains(selection.anchorNode) || !root.contains(selection.focusNode)) return
  const range = document.createRange()
  range.selectNodeContents(root)
  function offset(node: Node, index: number) {
    range.setEnd(node, index)
    return range.toString().length
  }
  return {
    anchor: offset(selection.anchorNode!, selection.anchorOffset),
    focus: offset(selection.focusNode!, selection.focusOffset),
  }
}

export function selectedText(): SelectionRange | undefined {
  const active = document.activeElement
  if (!(active instanceof HTMLElement) || !active.dataset.field) return
  const pos = offsets(active)
  if (!pos || pos.anchor === pos.focus) return
  return { field: active.dataset.field as FieldName, start: Math.min(pos.anchor, pos.focus), end: Math.max(pos.anchor, pos.focus) }
}

function position(root: HTMLElement, offset: number): [Node, number] {
  for (const span of root.children) {
    const length = span.textContent!.length
    if (offset <= length) return [span.firstChild!, offset]
    offset -= length
  }
  return [root, root.childNodes.length]
}

interface FieldProps {
  field: FieldName
  text: string
  problem: boolean
  style: Emphasis
  formatting?: Partial<Emphasis>[]
  onEdit: (text: string, caret: number) => void
  onToggle: (mark: Mark) => void
}

const shortcuts: Record<string, Mark> = { b: 'bold', i: 'italic', u: 'underline' }
const examples: Record<FieldName, string> = {
  'Line 1': 'e.g. pBRP007', 'Line 2': 'e.g. Prep A', 'Line 3': 'e.g. BRP',
  'Cap 1': 'e.g. 007', 'Cap 2': 'e.g. A', 'Cap 3': 'e.g. BRP',
}
const multipleCells = /[\r\n\t\u2028\u2029]/

export function TextField({ field, text, problem, style, formatting, onEdit, onToggle }: FieldProps) {
  const ref = useRef<HTMLDivElement>(null)
  const [rejected, setRejected] = useState(0)
  // Let the browser own the editable nodes while typing. Rebuild only when
  // run boundaries change, restoring the selection even for backwards drags.
  useLayoutEffect(() => {
    const root = ref.current!
    const runs = text ? textRuns(text, style, formatting) : []
    const unchanged = root.childNodes.length === runs.length && runs.every((run, i) => {
      const span = root.children[i]
      return span?.tagName === 'SPAN' && span.firstChild?.nodeValue === run.text && span.childNodes.length === 1
    })
    if (!unchanged) {
      const pos = document.activeElement === root && offsets(root)
      root.replaceChildren(...runs.map(run => {
        const span = document.createElement('span')
        span.textContent = run.text
        return span
      }))
      if (pos) window.getSelection()?.setBaseAndExtent(...position(root, pos.anchor), ...position(root, pos.focus))
    }
    runs.forEach((run, i) => {
      const span = root.children[i] as HTMLElement
      span.style.fontWeight = run.bold ? '700' : '400'
      span.style.fontStyle = run.italic ? 'italic' : 'normal'
      span.style.textDecoration = run.underline ? 'underline' : 'none'
    })
  })

  return <div className={'field row' + (problem || rejected ? ' flagged' : '')}
    onClick={event => { if (!ref.current?.contains(event.target as Node)) ref.current?.focus() }}>
    <span>{field}</span>
    <div ref={ref} contentEditable="plaintext-only" role="textbox" className="field-text"
      data-field={field} aria-label={field} spellCheck={false} aria-multiline="false"
      aria-describedby={problem ? 'warnings' : pieceFor(field) === 'cap' ? 'cap-note' : undefined}
      aria-placeholder={examples[field]}
      onPaste={event => {
        if (multipleCells.test(event.clipboardData.getData('text/plain'))) {
          event.preventDefault()
          setRejected(n => n + 1)
        }
      }}
      onDrop={event => {
        if (multipleCells.test(event.dataTransfer.getData('text/plain'))) {
          event.preventDefault()
          setRejected(n => n + 1)
        }
      }}
      onBlur={() => setRejected(0)}
      onKeyDown={event => {
        if (event.nativeEvent.isComposing) return
        if (event.key === 'Enter') event.preventDefault()
        const mark = shortcuts[event.key.toLowerCase()]
        if (mark && (event.metaKey || event.ctrlKey) && !event.altKey) {
          event.preventDefault()
          onToggle(mark)
        }
      }}
      onInput={event => {
        const root = event.currentTarget
        const value = root.textContent!
        // Also cover native insertion methods that don't emit a paste event.
        // Re-render the unchanged value instead of joining sample IDs.
        if (multipleCells.test(value) || root.querySelector('div, p')) {
          setRejected(n => n + 1)
          return
        }
        setRejected(0)
        onEdit(value, Math.min(offsets(root)?.focus ?? value.length, value.length))
      }} />
    {!!rejected && <span role="alert" className="paste-error">
      Paste one cell or line at a time. Use Batch for multiple samples.
    </span>}
  </div>
}

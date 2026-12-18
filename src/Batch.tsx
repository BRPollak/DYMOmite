import { useEffect, useMemo, useRef, useState } from 'react'
import { duplicateCaps } from './workbook'
import {
  ChevronLeft, ChevronRight, CircleAlert, FileSpreadsheet, TriangleAlert, X,
} from 'lucide-react'
import { Footer } from './Footer'
import type { PairLayout } from './layout'
import { textFields, type Issue, type LabelRow } from './model'
import { pairCount } from './print/plan'

export interface Proposal {
  file: string
  rows: LabelRow[]
  errors: Issue[]
  warnings?: Issue[]
}

interface GridProps {
  rows: LabelRow[]
  layouts: PairLayout[]
  duplicates: Map<number, Issue>
  selected?: number
  onSelect?: (index: number) => void
}

function counts(rows: LabelRow[]) {
  const total = rows.reduce((sum, row) => sum + row.copies, 0)
  return `${rows.length} ${rows.length === 1 ? 'row' : 'rows'} · ${pairCount(total)}`
}

export function issuesFor(layout: PairLayout, row: LabelRow, duplicates: Map<number, Issue>): Issue[] {
  if (!layout.tube.points && !layout.cap.points) {
    return [{ row: row.row, field: 'Copies', code: 'blank', message: 'Add tube or cap text to this row.' }]
  }
  const duplicate = duplicates.get(row.row)
  return [...layout.tube.issues, ...layout.cap.issues, ...(duplicate ? [duplicate] : [])]
}

function Grid({ rows, layouts, selected, onSelect, duplicates }: GridProps) {
  const active = useRef<HTMLTableRowElement>(null)
  useEffect(() => {
    active.current?.scrollIntoView({ block: 'nearest' })
  }, [selected])
  return <div className="table-wrap">
    <table aria-label={onSelect ? 'Batch rows' : 'Proposed rows'}>
      <thead><tr>
        {['Row', ...textFields, 'Copies'].map(field =>
          <th scope="col" key={field}>{field}</th>)}
      </tr></thead>
      <tbody>
        {rows.map((row, index) => {
          const issues = issuesFor(layouts[index], row, duplicates)
          const current = selected === index
          return <tr key={row.row} aria-current={current || undefined} ref={current ? active : null}
            onClick={onSelect ? () => onSelect(index) : undefined}>
            <th scope="row">
              {onSelect ? <button aria-label={'Edit row ' + row.row}>{row.row}</button> : row.row}
            </th>
            {[...row.lines, ...row.cap].map((text, i) => {
              const issue = issues.find(issue => issue.field === textFields[i])
              return <td key={i} className={issue ? 'cell-warning' : ''} title={issue?.message}>
                {issue && <TriangleAlert size={14} aria-label={issue.message} />}{text}
              </td>
            })}
            <td>{issues[0]?.field === 'Copies' && <TriangleAlert className="caution" size={14}
              aria-label={issues[0].message} />}{row.copies}</td>
          </tr>
        })}
      </tbody>
    </table>
  </div>
}

function IssueList({ issues, error }: { issues: Issue[]; error?: boolean }) {
  return <div className={error ? 'issue-list errors' : 'issue-list'} role="alert">
    <strong>{error ? <CircleAlert size={16} /> : <TriangleAlert size={16} />}
      {error ? 'Fix in Excel and choose the file again' : 'Check these rows before importing'}
    </strong>
    {issues.map(({ row, field, message }, i) => <p key={i}><b>Row {row} · {field}</b> — {message}</p>)}
  </div>
}

interface ImportReviewProps {
  proposal: Proposal
  layouts: PairLayout[]
  batch: boolean
  onCancel: () => void
  onChoose: () => void
  onImport: () => void
}

export function ImportReview({ proposal, layouts, batch, onCancel, onChoose, onImport }: ImportReviewProps) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const { file, rows, errors, warnings: excelWarnings = [] } = proposal
  const [confirmed, setConfirmed] = useState(false)
  const duplicates = useMemo(() => duplicateCaps(rows), [rows])
  const warnings = [...excelWarnings, ...layouts.flatMap((layout, i) => issuesFor(layout, rows[i], duplicates))]
  const blocked = errors.length > 0
  return <dialog className="modal panel" ref={ref} aria-labelledby="review-title" onCancel={onCancel}>
    <div className="modal-head row">
      <h2 id="review-title">Review import</h2>
      <button className="link-button" aria-label="Cancel import" onClick={onCancel}><X size={19} /></button>
    </div>
    <div className="file row">
      <FileSpreadsheet size={18} />
      <b title={file}>{file}</b>
      {!blocked && <span>{counts(rows)}</span>}
    </div>
    <div className="review-body">
      {blocked && <IssueList issues={errors} error />}
      {!!warnings.length && <IssueList issues={warnings} />}
      {!!rows.length && <Grid rows={rows} layouts={layouts} duplicates={duplicates} />}
    </div>
    <p className="review-note">
      {blocked ? 'Nothing has been replaced.' : batch ?
        'Importing replaces this batch and keeps only whole-label settings.' :
        'The batch uses your whole-label settings and keeps your single label separate.'}
      {' '}The workbook stays unchanged.
    </p>
    {!blocked && !!excelWarnings.length && <label className="import-confirm">
      <input type="checkbox" checked={confirmed} onChange={event => setConfirmed(event.target.checked)} />
      I checked the flagged Excel rows and want to include them as shown.
    </label>}
    <div className="modal-actions row">
      <button className="button secondary" onClick={onCancel}>Cancel</button>
      {blocked ? <button className="button primary" onClick={onChoose}>Choose another file</button>
        : <button className="button primary" disabled={!!excelWarnings.length && !confirmed}
          onClick={onImport}>{batch ? 'Replace batch' : 'Import batch'}</button>}
    </div>
    <Footer />
  </dialog>
}

interface BatchProps extends GridProps {
  selected: number
  onSelect: (index: number) => void
  onClose: () => void
  file: string
}

export function Batch({ rows, layouts, file, selected, onSelect, onClose, duplicates }: BatchProps) {
  const flagged = layouts.flatMap((layout, i) => issuesFor(layout, rows[i], duplicates).length ? [i] : [])
  return <section className="panel batch-panel" aria-label="Batch review">
    <div className="batch-head row">
      <h2 title={file}><FileSpreadsheet />Batch</h2>
      <span>{counts(rows)}</span>
      {!!flagged.length && <button className="link-button caution"
        onClick={() => onSelect(flagged.find(index => index > selected) ?? flagged[0])}>
        <TriangleAlert size={15} />{flagged.length} to check
      </button>}
      <div className="row browse">
        <button aria-label="Previous row" disabled={selected === 0} onClick={() => onSelect(selected - 1)}>
          <ChevronLeft />
        </button>
        <button aria-label="Next row" disabled={selected === rows.length - 1} onClick={() => onSelect(selected + 1)}>
          <ChevronRight />
        </button>
        <button aria-label="Close batch" title="Close batch" onClick={onClose}><X /></button>
      </div>
    </div>
    <Grid rows={rows} layouts={layouts} duplicates={duplicates} selected={selected} onSelect={onSelect} />
  </section>
}

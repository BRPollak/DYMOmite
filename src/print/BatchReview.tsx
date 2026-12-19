import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight, Printer, Square } from 'lucide-react'
import { hasLabelText, type LabelRow, type Styles } from '../model'
import { Review, RollConfirmation, type BatchStep, type ReviewProps } from './Review'
import { abortBatch } from './connect'
import { pairCount, planBatch, planCopies, type BatchPair, type LabelRange } from './plan'
import { maxBatchPairs } from './raster'
import { renderProof, type Proof } from './render'
import type { Roll } from './stock'

interface BatchProps extends ReviewProps {
  title: string
  single: boolean
  onResume: () => void
  rows: LabelRow[]
  styles: Styles
  file: string
  roll: Roll
  initialRange?: LabelRange
  onTransfer: (range: LabelRange | null) => void
  manualRange: boolean
}

interface Plan {
  pairs: BatchPair[]
  styles: Styles
  roll: Roll
  workbook: boolean
}

interface Result {
  plan: Plan
  proofs?: Proof[]
  error?: string
}

interface Transfer {
  ticket: string
  sent: number
  phase: 'sending' | 'stopping' | 'stopFailed' | 'stopped' | 'uncertain'
}

function Progress({ sent, total }: { sent: number; total: number }) {
  return <div className="batch-progress">
    <div className="row">
      <strong role="status">{sent} of {total} labels submitted</strong>
      <span>{Math.round(100 * sent / total)}%</span>
    </div>
    <progress value={sent} max={total} aria-label="Labels submitted" />
  </div>
}

// A large workbook can take many frames to rasterize. Let the operator
// edit the range or cancel, never approving a partial or outdated run.
function useProofs(plan?: Plan) {
  const [result, setResult] = useState<Result>()
  useEffect(() => {
    if (!plan) return
    const { pairs, styles, roll, workbook } = plan
    const proofs: Proof[] = []
    let timer: number
    const prepare = () => {
      const start = performance.now()
      while (proofs.length < pairs.length) {
        const i = proofs.length
        const { row } = pairs[i]
        try {
          proofs.push(i && pairs[i - 1].row === row ? proofs[i - 1] : renderProof(roll, { row, styles }))
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Could not prepare this label.'
          setResult({ plan, error: (workbook ? 'Row ' + row.row + ' · ' : '') + message })
          return
        }
        if (performance.now() - start > 16 && proofs.length < pairs.length) {
          timer = window.setTimeout(prepare, 0)
          return
        }
      }
      setResult({ plan, proofs })
    }
    timer = window.setTimeout(prepare, 0)
    return () => window.clearTimeout(timer)
  }, [plan])
  return result?.plan === plan ? result : undefined
}

export function BatchReview({ rows, file, styles, roll, single, onResume, initialRange,
  onTransfer, manualRange, ...props }: BatchProps) {
  const total = rows.reduce((sum, row) => sum + row.copies, 0)
  const [first, setFirst] = useState(manualRange ? '' : String(initialRange?.first ?? 1))
  const [last, setLast] = useState(manualRange ? '' : file ? String(initialRange?.last ?? total) : single ? '1' : '3')
  const [index, setIndex] = useState(0)
  const [started, setStarted] = useState<Proof[]>()
  const [transfer, setTransfer] = useState<Transfer>()
  const locked = props.busy || !!started
  const { plan, error } = useMemo(() => {
    try {
      const pairs = file ? planBatch(rows, Number(first), Number(last)) : planCopies(rows[0], Number(last))
      return { plan: { pairs, styles, roll, workbook: !!file } }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Check the label range.' }
    }
  }, [rows, file, first, last, styles, roll])
  const blank = single && !hasLabelText(rows[0].lines, rows[0].cap)
  const result = useProofs(blank ? undefined : plan)
  const pairs = plan?.pairs ?? []
  const current = pairs[index]
  const proofs = started ?? result?.proofs
  const action = started ? 'Print remaining ' + pairCount(started.length - 1) :
    pairs.length === 1 ? 'Print 1 label' : 'Print first label'

  // A dialog unmounts after a run. Inline controls stay in the editor.
  function resetCopies() {
    setLast('1')
    setStarted(undefined)
    setTransfer(undefined)
  }

  function cancelCopies() {
    resetCopies()
    props.onClose()
  }

  async function send(pages: Proof[], offset: number, step?: BatchStep) {
    const result = await props.onSubmit(pages, step)
    if (file && total > maxBatchPairs) {
      const count = result?.tone === 'ok' ? pages.length : result?.stoppedAt
      if (result?.uncertain) onTransfer(null)
      else if (count) onTransfer({ first: pairs[offset].number, last: pairs[offset + count - 1].number })
    }
    return result
  }

  async function submit(reviewed: Proof[]) {
    // Only a confirmed successful transfer advances the run. Keep the exact
    // reviewed pixels, independent of which label is selected for preview.
    if (!started) {
      if (reviewed.length === 1) return send(reviewed, 0)
      return send([reviewed[0]], 0, { onFirstSent() {
        setStarted(reviewed)
        setIndex(0)
      } })
    }
    if (!props.ticket || transfer) return
    const ticket = props.ticket
    setTransfer({ ticket, sent: 1, phase: 'sending' })
    const outcome = await send(started.slice(1), 1, {
      onProgress: sent => setTransfer(current => current && { ...current, sent: sent + 1 }),
    })
    if (outcome?.stoppedAt !== undefined) {
      setTransfer({ ticket, sent: outcome.stoppedAt + 1, phase: 'stopped' })
    } else if (outcome?.uncertain) {
      setTransfer(current => current && { ...current, phase: 'uncertain' })
    } else if (single && outcome?.tone === 'ok') {
      resetCopies()
    } else {
      setTransfer(undefined)
    }
  }

  async function abort() {
    if (!transfer || !['sending', 'stopFailed'].includes(transfer.phase)) return
    const { ticket } = transfer
    setTransfer(current => current && { ...current, phase: 'stopping' })
    if (!await abortBatch(ticket)) {
      setTransfer(current => current?.ticket === ticket && current.phase === 'stopping' ?
        { ...current, phase: 'stopFailed' } : current)
    }
  }

  if (transfer && started) {
    const { sent, phase } = transfer
    const stopped = phase === 'stopped'
    const stopping = phase === 'stopping'
    const finished = stopped || phase === 'uncertain'
    const remaining = started.length - sent
    const previous = pairs[sent - 1]
    const reviewRemaining = () => {
      if (file) setFirst(String(pairs[sent].number))
      else setLast(String(remaining))
      setIndex(0)
      setStarted(undefined)
      setTransfer(undefined)
      onResume()
    }
    const actions = finished ? <>
      <button className="button secondary" disabled={props.busy} onClick={single ? cancelCopies : props.onClose}>Close</button>
      {stopped && <button className="button primary" disabled={props.busy} onClick={reviewRemaining}>
        Review remaining {pairCount(remaining)}
      </button>}
    </> : <button className="button abort-print" disabled={stopping || remaining === 1} onClick={abort}>
      <Square size={14} fill="currentColor" />
      {stopping ? 'Stopping…' : remaining === 1 ? 'Finishing…' : 'Abort printing'}
    </button>
    const details = <>
      <Progress sent={sent} total={started.length} />
      {file && <p>Last submitted · Label {previous.number} · Row {previous.row.row} · Copy {previous.copy}/{previous.row.copies}</p>}
      <div className="batch-step" role="status">
        {stopped ? <>
          <strong>{pairCount(remaining)} left to send.</strong>{' '}
          {file && <>The next label is {pairs[sent].number}. </>}Review the remaining labels after checking the strip.
        </> : phase === 'uncertain' ? <>
          <strong>Final count unknown.</strong> Check the strip before choosing a new {file ? 'range' : 'quantity'}.
        </> : stopping ? <>
          <strong>Stopping after the current label…</strong> Wait for the strip to reach the tear bar.
        </> : <>
          {remaining > 1 && 'If you abort, the current label will finish. '}Labels already sent may still be printing.
        </>}
      </div>
      {phase === 'stopFailed' && remaining > 1 &&
        <p role="alert" className="warning">Stop request unconfirmed. Printing may continue. Try again.</p>}
    </>
    if (single) return <div className="single-print">
      {details}
      <div className="row single-actions">{actions}</div>
    </div>
    return <Review {...props} proofs={started} index={sent - 1} actions={actions}>
      <p className="batch-source" title={file}>{file || 'Copies of the current label'}</p>
      {details}
    </Review>
  }

  const quantity = <label className={single ? 'single-copies' : undefined}>{file ? 'Last label' : 'Copies'}
    <input type="number" min="1" max={file ? total : maxBatchPairs} step="1" value={last} disabled={locked}
      onFocus={event => { if (single) event.currentTarget.select() }}
      onChange={event => { setLast(event.target.value); setIndex(0) }} />
  </label>
  const issue = error || result?.error
  const inspection = started && <>
    <Progress sent={1} total={started.length} />
    <div className="batch-step" id="inspect-first" role="status">
      <strong>Check the first label.</strong> Leave it attached. If it looks right, print the rest.
    </div>
  </>
  if (single) {
    const ready = !!proofs && !props.busy && (!started || !!props.ticket)
    return <div className="single-print">
      {issue && <p className="caution" role="alert">{issue}</p>}
      {inspection}
      <div className="row single-actions">
        <RollConfirmation {...props} describedBy={started ? 'inspect-first' : 'print-tip'} disabled={!ready} />
        {started ? <button className="button secondary" disabled={props.busy} onClick={cancelCopies}>Cancel</button>
          : quantity}
        <button className="button primary" disabled={!ready || !props.rollConfirmed}
          onClick={event => { if (proofs && event.detail < 2) submit(proofs) }}>
          <Printer size={17} />{action}
        </button>
      </div>
    </div>
  }

  const smallRows = new Set(proofs?.flatMap((p, i) => p.small ? [pairs[i].row.row] : []))
  return <Review {...props} action={action} onSubmit={submit}
    proofs={proofs} index={index} error={issue}>
    <p className="batch-source" title={file}>{file || 'Copies of the current label'}</p>
    {file && <p>{rows.length} {rows.length === 1 ? 'row' : 'rows'} · {pairCount(total)} including copies</p>}
    {file && total > maxBatchPairs && <p>Up to {maxBatchPairs} per run. Check the range before printing.</p>}
    <div className="roll-fields">
      {file && <label>First label
        <input type="number" min="1" max={total} value={first} disabled={locked}
          onChange={event => { setFirst(event.target.value); setIndex(0) }} />
      </label>}
      {quantity}
    </div>
    {file && current && <div className="proof-picker row">
      <button className="ctrl" aria-label="Previous label" disabled={props.busy || !index}
        onClick={() => setIndex(index - 1)}><ChevronLeft size={17} /></button>
      <select aria-label="Preview label" disabled={props.busy} value={index} onChange={e => setIndex(Number(e.target.value))}>
        {pairs.map(({ number, row, copy }, i) =>
          <option value={i} key={number}>Label {number} · Row {row.row} · Copy {copy}/{row.copies}</option>)}
      </select>
      <button className="ctrl" aria-label="Next label" disabled={props.busy || index === pairs.length - 1}
        onClick={() => setIndex(index + 1)}><ChevronRight size={17} /></button>
    </div>}
    {inspection}
    {!started && proofs && proofs.length > 1 && <div className="batch-step" role="status">
      <strong>{pairCount(proofs.length)} selected.</strong> Only the first label will print now. Check it before printing the rest.
    </div>}
    {smallRows.size > 0 && <p className="warning" role="alert" title={file ? 'Rows ' + [...smallRows].join(', ') : undefined}>
      Text below 6 pt may be hard to read{file && (smallRows.size > 6
        ? ' in ' + smallRows.size + ' rows' : ' in rows ' + [...smallRows].join(', '))}.
    </p>}
  </Review>
}

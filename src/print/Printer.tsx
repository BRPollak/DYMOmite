import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Info, Printer as PrinterIcon, SlidersHorizontal } from 'lucide-react'
import { BatchReview } from './BatchReview'
import { PrintImage, Review, type BatchStep, type ReviewProps } from './Review'
import { nextRange, pairCount, workbookError, type LabelRange } from './plan'
import { maxBatchPairs } from './raster'
import { loadRoll, saveRoll } from './settings'
import type { LabelRow, Styles } from '../model'
import { requestPrinter, type PrinterState } from './connect'
import { renderProof, type Proof } from './render'
import { andwinRoll, macRoll, type Roll } from './stock'
import './print.css'

const model = 'DYMO LabelWriter 450 Turbo'
const batchTitle = 'Review and print batch'
type ReviewMode = 'test' | 'batch'
const measurements: [keyof Roll, string][] = [
  ['width', 'Backing width'], ['pitch', 'Label spacing'],
  ['tubeX', 'Tube X'], ['tubeY', 'Tube Y'], ['capX', 'Cap X'], ['capY', 'Cap Y'],
]

interface PrinterProps {
  rows: LabelRow[]
  selected: number
  file: string
  styles: Styles
  reading: boolean
  batch: boolean
  importId: number
  singleRun: boolean
  onSingleRunChange: (active: boolean) => void
}

export function Printer({ rows, selected, file, styles, reading, batch, importId,
  singleRun, onSingleRunChange }: PrinterProps) {
  const [printer, setPrinter] = useState<PrinterState | null>(null)
  const [connection, setConnection] = useState<Pick<PrinterState, 'text' | 'tone'> | null>(null)
  const [checking, setChecking] = useState(false)
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const [review, setReview] = useState<ReviewMode | null>(null)
  const [roll, setRoll] = useState(loadRoll)
  // Shared by all print controls for this app instance, never saved with the roll.
  const [rollConfirmed, setRollConfirmed] = useState(false)
  // A null history indicates an uncertain USB result. Never guess which
  // labels are safe to send after a lost reply.
  const [sent, setSent] = useState<LabelRange[] | null>([])
  useEffect(() => { setSent([]) }, [importId])
  const total = file ? rows.reduce((sum, row) => sum + row.copies, 0) : 0
  const large = total > maxBatchPairs
  const next = large && sent ? nextRange(total, sent) : undefined
  useEffect(() => {
    setPrinter(current => current?.tone === 'ok' && !current.ticket ? null : current)
  }, [rows, selected, file, styles, batch, importId])
  const issue = useMemo(() => file && workbookError(rows), [file, rows])
  const blocked = reading || busy || checking || !!issue
  const stopped = printer?.stoppedAt !== undefined
  const stoppedText = batch ? 'Batch stopped' : 'Printing stopped'
  const autoCheck = (!!review || singleRun) && !busy && !printer?.uncertain && !stopped

  // A manual check is a short-lived status display. Discard its ticket so
  // each print or review checks again.
  async function testConnection() {
    if (checking || busy || review || singleRun) return
    setChecking(true)
    setConnection(null)
    setPrinter(current => current?.uncertain || current?.stoppedAt !== undefined ? current : null)
    try {
      const { text, tone } = await requestPrinter()
      setConnection({ text, tone })
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    if (!connection) return
    const timer = window.setTimeout(() => setConnection(null), 30_000)
    return () => window.clearTimeout(timer)
  }, [connection])

  function openReview(mode: ReviewMode) {
    setConnection(null)
    setPrinter(null)
    setReview(mode)
  }

  // Only status requests repeat, in a dialog or while inspecting the first copy.
  useEffect(() => {
    if (!autoCheck) return
    let cancelled = false
    // Refresh before the server's five-minute ticket expires.
    const delay = printer?.ticket ? 270_000 : printer ? 5_000 : 0
    async function check() {
      if (printer?.ticket) {
        setPrinter(null)
        return
      }
      // A check in a background tab would invalidate the active tab's ticket.
      if (document.hidden) {
        document.addEventListener('visibilitychange', check, { once: true })
        return
      }
      const result = await requestPrinter()
      if (!cancelled) setPrinter(result)
    }
    const timer = window.setTimeout(check, delay)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [autoCheck, printer])

  async function run(proofs: Proof[], step?: BatchStep) {
    if (pending.current || !rollConfirmed || blocked || printer?.uncertain || stopped) return
    const direct = !batch && !review && !singleRun
    pending.current = true
    setBusy(true)
    try {
      // No background polling while editing. One click checks the printer
      // and sends the current proof only if that check succeeds.
      let ticket = printer?.ticket
      if (direct) {
        onSingleRunChange(true)
        setConnection(null)
        setPrinter({ text: 'Checking printer…' })
        const checked = await requestPrinter()
        if (!checked.ticket) {
          setPrinter(checked)
          onSingleRunChange(false)
          return
        }
        ticket = checked.ticket
      }
      if (!ticket) return
      setPrinter({ text: step?.onProgress ? (batch ? 'Printing batch…' : 'Printing copies…') : 'Sending ' + pairCount(proofs.length) + '…' })
      // Multiple copies use the batch protocol for both the first label and the rest.
      const result = await requestPrinter({
        proofs, batch: review === 'batch' || !!step, ticket, onProgress: step?.onProgress,
      })
      if (result.tone === 'ok' && step?.onFirstSent) {
        step.onFirstSent()
        setPrinter(null)
      } else {
        // The remaining transfer has its own ticket. Include the inspected
        // label in the operator's total for the whole run.
        if (step?.onProgress && result.tone === 'ok') {
          setPrinter({ text: 'Submitted all ' + pairCount(proofs.length + 1) + '. Check the strip before tearing.', tone: 'ok' })
        } else if (result.stoppedAt !== undefined) {
          setPrinter({ ...result, text: stoppedText + '. ' + (result.stoppedAt + 1) + ' of ' + (proofs.length + 1) +
            ' labels submitted. Check the strip before printing again.' })
        } else setPrinter(result)
        if (result.tone === 'ok') setReview(null)
        if (direct || (singleRun && result.tone === 'ok')) onSingleRunChange(false)
      }
      return result
    } finally {
      setBusy(false)
      pending.current = false
    }
  }

  const status = (text?: string, tone = printer?.tone) => <div className="printer-info">
    <strong>{model}</strong>
    <span className={tone} role="status">{text}</span>
    {issue && <span className="caution">Printing blocked. {issue}</span>}
    {connection && (stopped || printer?.uncertain) && <span className="caution">{printer.text}</span>}
  </div>

  const checkStrip = !batch && !singleRun && (stopped || printer?.uncertain)

  function resetRun() {
    onSingleRunChange(false)
    setPrinter(null)
  }

  const shared: ReviewProps = {
    ticket: printer?.ticket, busy, onSubmit: run,
    rollConfirmed, onRollConfirmedChange: setRollConfirmed,
    onClose: () => {
      setReview(null)
      if (singleRun || (!stopped && !printer?.uncertain)) resetRun()
    },
    device: status(stopped ? stoppedText : !printer ? 'Checking printer…' :
      autoCheck && !printer.ticket ? printer.text + ' Rechecking automatically…' : printer.text),
  }
  return <div className="panel print-panel">
    <div className="print-tip row" id="print-tip">
      <Info size={17} />
      {large && sent === null ? <p><strong>Final count unknown.</strong> Inspect the strip and choose a range manually.</p>
        : large && !next ? <p><strong>No ranges left.</strong> Choose a range manually to reprint.</p>
        : next && sent?.length ? <>
          <p>Review labels <strong>{next.first}–{next.last}</strong> of {total}.</p>
          <button className="link-button next-batch" disabled={blocked} onClick={() => openReview('batch')}>
            Next batch <ChevronRight size={15} />
          </button>
        </> : <p><strong>Print a test label first.</strong> It may be off-center. Leave it attached to keep the next labels aligned.</p>}
    </div>
    <section aria-label="USB printer">
      <div className="printer-panel row">
        <PrinterIcon size={21} />
        {singleRun ? shared.device : status(checking ? 'Checking printer…' : connection?.text ?? printer?.text,
          connection?.tone ?? printer?.tone)}
        <div className="row printer-actions">
          <button className="button secondary" disabled={checking || busy || !!review || singleRun}
            onClick={testConnection}>Test connection</button>
          <button className="button secondary" disabled={blocked || singleRun} onClick={() => openReview('test')}>
            Test print
          </button>
          {batch && <button className="button primary" disabled={blocked} onClick={() => openReview('batch')}>
            {batchTitle} <ChevronRight size={15} />
          </button>}
        </div>
      </div>
      {checkStrip && <button className="link-button check-strip" onClick={resetRun}>I’ve checked the strip</button>}
      {(!batch || review === 'batch') && <BatchReview {...shared} single={!batch}
        busy={blocked || !!checkStrip || review === 'test'} title={batchTitle} rows={rows} file={file} styles={styles}
        initialRange={next} manualRange={large && !next}
        onTransfer={range => setSent(previous => range && previous ? [...previous, range] : null)}
        roll={roll} onResume={resetRun} />}
    </section>
    {review === 'test' && <TestReview {...shared} row={rows[selected]}
      workbook={!!file} styles={styles} roll={roll} onRoll={setRoll} />}
  </div>
}

interface TestProps extends ReviewProps {
  row: LabelRow
  workbook: boolean
  styles: Styles
  roll: Roll
  onRoll: (roll: Roll) => void
}

function TestReview({ row, workbook, styles, roll, onRoll, ...props }: TestProps) {
  const { busy } = props
  const [current, setCurrent] = useState(false)
  const [draft, setDraft] = useState<Roll>()
  const [saveFailed, setSaveFailed] = useState(false)
  const settings = useRef<HTMLDialogElement>(null)
  const result = useMemo(() => {
    try {
      return { proofs: [renderProof(draft ?? roll, current ? { row, styles } : undefined)] }
    } catch (error) {
      return { error: error instanceof Error ? error.message : 'Unable to render this label.' }
    }
  }, [draft, roll, row, styles, current])
  return <>
    <Review {...props} {...result} title="Review test print">
      <div className="group row" role="group" aria-label="Test content">
        <button className="ctrl" disabled={busy} aria-pressed={!current} onClick={() => setCurrent(false)}>
          Calibration
        </button>
        <button className="ctrl" disabled={busy} aria-pressed={current} onClick={() => setCurrent(true)}>
          {workbook ? 'Row ' + row.row : 'Current label'}
        </button>
      </div>
      <p>{current ? (workbook ? 'One label from this row. Copies and other rows are ignored.' :
        'One copy of the label shown in the editor.') :
        'TEST 007 and cap 007 with center marks.'}</p>
      <button className="link-button adjust" disabled={busy}
        onClick={() => { setDraft(roll); settings.current?.showModal() }}>
        <SlidersHorizontal size={15} />Adjust roll settings
      </button>
      {result.proofs?.[0].small && <p className="warning" role="alert">Text below 6 pt may be hard to read. Review it at actual size.</p>}
    </Review>
    <dialog ref={settings} className="panel modal print-modal roll" aria-labelledby="roll-title"
      onClose={() => { setDraft(undefined); setSaveFailed(false) }}>
      <div className="modal-head"><h2 id="roll-title">Adjust roll settings</h2></div>
      {draft && <div className="review-body">
        <div className="print-content">
          {result.proofs ? <PrintImage proof={result.proofs[0]} /> : <div className="no-proof">Preview unavailable</div>}
          <div>
            <p>All values are in mm. With the tube on the left and the text upright, increase Y to move right and decrease X to move down. Label spacing is the distance between registration marks.</p>
            <div className="roll-fields">
              {measurements.map(([key, name]) => <label key={key}>
                {name}
                <input type="number" step="any" min="0" value={draft[key]}
                  onChange={event => setDraft({ ...draft, [key]: event.target.value })} />
              </label>)}
            </div>
            <div className="roll-presets row">
              <button className="link-button" onClick={() => setDraft(andwinRoll)}>Restore defaults</button>
              <button className="link-button" onClick={() => setDraft(macRoll)}>Use Mac template</button>
            </div>
            {result.error && <p className="warning" role="alert">{result.error}</p>}
            {saveFailed ? <p className="warning" role="alert">Could not save settings. Check available storage and try again.</p>
              : <p>Applied measurements are saved on this Mac.</p>}
          </div>
        </div>
      </div>}
      <div className="modal-actions row">
        <button className="button secondary" onClick={() => settings.current?.close()}>Cancel</button>
        <button className="button primary" disabled={!result.proofs} onClick={() => {
          if (!draft || !saveRoll(draft)) { setSaveFailed(true); return }
          onRoll(draft)
          settings.current?.close()
        }}>Apply settings</button>
      </div>
    </dialog>
  </>
}

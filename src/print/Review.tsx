import { useEffect, useRef, type ReactNode } from 'react'
import { Printer as PrinterIcon, TriangleAlert, X } from 'lucide-react'
import { Footer } from '../Footer'
import { stock } from '../layout'
import type { PrinterState } from './connect'
import type { Proof } from './render'

export function PrintImage({ proof }: { proof: Proof }) {
  const { page, image } = proof
  return <figure className="print-image">
    <svg role="img" aria-label="Tube and cap print preview" viewBox={`0 0 ${page.width} ${page.pitch}`}>
      <image href={image} width={page.width} height={page.pitch} preserveAspectRatio="none" />
      <g stroke="#abb6c1" fill="none" strokeWidth={0.13}>
        <rect x={page.tubeX - stock.height / 2} y={page.tubeY - stock.width / 2}
          width={stock.height} height={stock.width} rx={stock.tubeCornerRadius} />
        <circle cx={page.capX} cy={page.capY} r={stock.diameter / 2} />
      </g>
    </svg>
  </figure>
}

export interface BatchStep {
  onFirstSent?: () => void
  onProgress?: (sent: number) => void
}

export interface ReviewProps {
  ticket?: string
  busy: boolean
  rollConfirmed: boolean
  onRollConfirmedChange: (confirmed: boolean) => void
  onSubmit: (proofs: Proof[], step?: BatchStep) => Promise<PrinterState | void>
  onClose: () => void
  device: ReactNode
}

interface ConfirmationProps extends Pick<ReviewProps, 'rollConfirmed' | 'onRollConfirmedChange'> {
  disabled: boolean
  describedBy: string
}

export function RollConfirmation({ rollConfirmed, onRollConfirmedChange, disabled, describedBy }: ConfirmationProps) {
  return <label className="print-confirm">
    <input type="checkbox" aria-describedby={describedBy} checked={rollConfirmed} disabled={disabled}
      onChange={event => onRollConfirmedChange(event.target.checked)} />
    <span>I’ve checked the label position and have enough labels for this session.</span>
  </label>
}

interface DialogProps extends Omit<ReviewProps, 'onSubmit'> {
  onSubmit: (proofs: Proof[]) => void
  actions?: ReactNode
  title: string
  action?: string
  proofs?: Proof[]
  index?: number
  error?: string
  children: ReactNode
}

export function Review({ title, action = 'Print 1 label', actions, ticket, busy, onSubmit, onClose, device,
  rollConfirmed, onRollConfirmedChange, proofs, index = 0, error, children }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => { dialog.current?.showModal() }, [])
  const proof = proofs?.[index]
  const ready = !!ticket && !!proof && !busy
  return <dialog ref={dialog} className="modal panel print-modal" aria-labelledby="print-title"
    onCancel={event => { event.preventDefault(); if (!busy) onClose() }}>
    <div className="modal-head row">
      <h2 id="print-title">{title}</h2>
      <button className="link-button" aria-label="Close print review" disabled={busy} onClick={onClose}>
        <X size={19} />
      </button>
    </div>
    <div className="review-body">
      <div className="print-content">
        <div className="print-device">
          {device}
          {proof ? <PrintImage proof={proof} /> :
            <div className="no-proof"><PrinterIcon size={28} />{error ? 'Preview unavailable' : 'Preparing preview…'}</div>}
        </div>
        <div className="print-options">
          <strong className="stock-name">Tube/cap combo</strong>
          {children}
          {error && <p className="warning" role="alert">{error}</p>}
          {!actions && <>
            <p className="warning" id="print-alignment">
              <TriangleAlert size={16} aria-hidden="true" />
              <span>After you tear off the strip, the first label is likely to be off-center. The rest are usually centered.</span>
            </p>
            <RollConfirmation describedBy="print-alignment" disabled={!ready}
              rollConfirmed={rollConfirmed} onRollConfirmedChange={onRollConfirmedChange} />
          </>}
        </div>
      </div>
    </div>
    <div className="modal-actions row">
      {actions ?? <>
        <button className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" disabled={!ready || !rollConfirmed}
          onClick={() => { if (proofs) onSubmit(proofs) }}>
          <PrinterIcon size={17} />{action}
        </button>
      </>}
    </div>
    <Footer />
  </dialog>
}

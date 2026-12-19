import { useEffect, useMemo, useRef, useState } from 'react'
import { version } from '../package.json'
import { Download, FileSpreadsheet, FileUp, Layers, Tag, TriangleAlert } from 'lucide-react'
import { Batch, ImportReview, issuesFor, type Proposal } from './Batch'
import { Editor } from './Editor'
import { clearFormatting } from './formatting'
import { Footer } from './Footer'
import { Preview } from './Preview'
import { Printer } from './print/Printer'
import { layoutPair } from './layout'
import { measure } from './measure'
import { defaultStyle, type Issue, type LabelRow, type Styles } from './model'
import { duplicateCaps, hasEdits, type WorkbookContents } from './workbook'

const blank: LabelRow = { row: 1, lines: ['', '', ''], cap: ['', '', ''], copies: 1 }

interface Draft {
  rows: LabelRow[]
  styles: Styles
  selected: number
  file: string
  original?: WorkbookContents
}

function Warnings({ issues, batch }: { issues: Issue[]; batch: boolean }) {
  const messages = new Map<string, string[]>()
  for (const { field, message } of issues) {
    if (!batch && field === 'Copies') continue
    messages.set(message, [...(messages.get(message) ?? []), field])
  }
  if (!messages.size) return null
  return <div id="warnings" className="warning" role="alert">
    <TriangleAlert size={16} />
    <div>{[...messages].map(([message, fields]) =>
      <p key={message}><b>{batch && `Row ${issues[0].row} · `}{fields.join(', ')}</b> — {message}</p>)}</div>
  </div>
}

export default function App() {
  const [batch, setBatch] = useState(false)
  const [singleRun, setSingleRun] = useState(false)
  const [manual, setManual] = useState<Draft>({
    rows: [blank], styles: { tube: defaultStyle, cap: defaultStyle }, selected: 0, file: '',
  })
  // Reusing a contentEditable node can apply native Undo to another sample
  // with identical text. Replacing a workbook can also reuse its name and rows.
  const [importId, setImportId] = useState(0)
  const [workbook, setWorkbook] = useState<Draft | null>(null)
  const dirty = !!workbook?.original && hasEdits(workbook, workbook.original)
  useEffect(() => {
    if (!dirty) return
    function confirmQuit(event: BeforeUnloadEvent) {
      event.preventDefault()
      event.returnValue = true
    }
    window.addEventListener('beforeunload', confirmQuit)
    return () => window.removeEventListener('beforeunload', confirmQuit)
  }, [dirty])
  // Until a workbook is loaded, Batch prints copies of the manual label.
  const draft = batch && workbook ? workbook : manual
  const { rows, selected, file, styles } = draft
  const active = rows[selected]
  const showExamples = !file && !active.lines.some(Boolean) && !active.cap.some(Boolean)
  function update(change: Partial<Draft>) {
    const save = file ? setWorkbook : setManual
    save({ ...draft, ...change })
  }
  const [reading, setReading] = useState(false)
  const [proposal, setProposal] = useState<Proposal | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  const closeDialog = useRef<HTMLDialogElement>(null)
  const layouts = useMemo(() => rows.map(row => layoutPair(row, styles, measure)), [rows, styles])
  const duplicates = useMemo(() => duplicateCaps(rows), [rows])

  async function readWorkbook(input: HTMLInputElement) {
    const workbook = input.files?.[0]
    if (!workbook) return
    input.value = ''
    setProposal(null)
    setReading(true)
    try {
      const { importExcel } = await import('./importExcel')
      const result = await importExcel(await workbook.arrayBuffer())
      setProposal({ file: workbook.name, ...result })
    } catch {
      setProposal({
        file: workbook.name, rows: [],
        errors: [{ row: 1, field: 'Workbook', message: 'Could not read the file. Try a different .xlsx workbook.' }],
      })
    } finally {
      setReading(false)
    }
  }

  return <>
    <header className="app-bar">
      <div className="shell row">
        <h1><img src="/dymomite.svg" width="38" height="38" alt="" />DYMOmite</h1>
        <span className="app-version">v{version}</span>
        <div className="mode-switch row" role="group" aria-label="Label mode">
          <button className="button secondary" aria-pressed={!batch} disabled={reading} onClick={() => setBatch(false)}>
            <Tag size={16} />Single label
          </button>
          <button className="button secondary" aria-pressed={batch} disabled={reading || singleRun} onClick={() => setBatch(true)}>
            <Layers size={16} />Batch
          </button>
        </div>
      </div>
    </header>
    <main className="shell">
      {batch && <div className="row batch-tools">
        {file ? <strong className="row" title={file}><FileSpreadsheet size={17} /><span>{file}</span>
          {dirty && <small title="Edits last until you quit">Edited</small>}</strong>
          : <p>Print copies of this label or import an Excel workbook.</p>}
        <div className="row actions">
          <a className="button secondary" href="/DYMOmite-template.xlsx" download>
            <Download size={17} /><span>Download Excel batch template</span>
          </a>
          <input hidden type="file" ref={picker} accept=".xlsx" aria-label="Excel workbook"
            onChange={event => readWorkbook(event.target)} />
          <button className="button primary" disabled={reading} onClick={() => picker.current?.click()}>
            <FileUp size={17} />{reading ? 'Reading…' : 'Import Excel'}
          </button>
        </div>
      </div>}
      <div className={'workspace' + (file ? ' has-batch' : '')}>
        <Editor key={file ? importId + '-' + selected : 'manual'}
          locked={singleRun}
          row={active} styles={styles} layout={layouts[selected]} batch={!!file} showExamples={showExamples}
          onEdit={next => update({ rows: rows.map((row, i) => i === selected ? next : row) })}
          onStyle={(piece, change, mark) => {
            update({
              rows: mark ? rows.map(row => clearFormatting(row, piece, mark)) : rows,
              styles: { ...styles, [piece]: { ...styles[piece], ...change } },
            })
          }} />
        <div className="workbench">
          <Preview layout={layouts[selected]} showExamples={showExamples} />
          {file && <Batch rows={rows} layouts={layouts} duplicates={duplicates} selected={selected} onSelect={index => update({ selected: index })}
            file={file} onClose={() => closeDialog.current?.showModal()} />}
          <Printer rows={rows} selected={selected} file={file} styles={styles} reading={reading} batch={batch}
            importId={importId} singleRun={singleRun} onSingleRunChange={setSingleRun} />
        </div>
      </div>
      <Warnings issues={issuesFor(layouts[selected], rows[selected], duplicates)} batch={!!file} />
    </main>
    <div className="shell workspace-info row">
      <span>Label: Andwin Scientific 91386000 · Fisher NC0314228</span>
      <Footer />
    </div>
    {proposal && <ImportReview proposal={proposal} batch={!!file}
      layouts={proposal.rows.map(row => layoutPair(row, styles, measure))}
      onChoose={() => picker.current?.click()} onCancel={() => setProposal(null)}
      onImport={() => {
        setImportId(id => id + 1)
        setWorkbook({ rows: proposal.rows, file: proposal.file, selected: 0, styles,
          original: { rows: proposal.rows, styles } })
        setProposal(null)
      }} />}
    <dialog className="panel modal confirm" ref={closeDialog} aria-labelledby="close-title">
      <h2 id="close-title">Close this batch?</h2>
      <p>Edits to this batch will be lost. Your single label and original workbook will stay unchanged.</p>
      <div className="modal-actions row">
        <button className="button secondary" onClick={() => closeDialog.current?.close()}>Cancel</button>
        <button className="button primary" onClick={() => {
          closeDialog.current?.close()
          setWorkbook(null)
          setBatch(false)
        }}>Close batch</button>
      </div>
      <Footer />
    </dialog>
  </>
}

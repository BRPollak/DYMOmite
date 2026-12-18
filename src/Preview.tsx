import { useId } from 'react'
import { CircleCheck, TriangleAlert } from 'lucide-react'
import { formatPoints, layoutPair, mmPerPoint, stock, underline, type PairLayout } from './layout'
import { measure } from './measure'
import { defaultStyle, placeholders, type Piece } from './model'

const { width, height, diameter, gap } = stock
const capLeft = width + gap
const capX = capLeft + diameter / 2
const exampleLayout = layoutPair({ row: 1, copies: 1, ...placeholders },
  { tube: defaultStyle, cap: defaultStyle }, measure)

interface PreviewProps {
  layout: PairLayout
  showExamples: boolean
}

function Pair({ layout, showExamples }: PreviewProps) {
  const uid = useId()
  function text(piece: Piece, centerX: number) {
    const { points, lines } = (showExamples ? exampleLayout : layout)[piece]
    const em = (points ?? 0) * mmPerPoint
    return <g clipPath={`url(#${uid}-${piece})`}>
      <g data-piece={piece} transform={`translate(${centerX} ${height / 2})`}
        aria-hidden={showExamples || undefined} className={showExamples ? 'example-text' : undefined}
        fontSize={em} fontFamily="Arial, sans-serif" fill="black" textRendering="geometricPrecision">
        {lines.map(({ x, y, runs }, index) => <g key={index}>
          <text x={x} y={y} style={{ whiteSpace: 'pre' }}>
            {runs.map((run, i) => <tspan key={i} x={run.x} fontWeight={run.bold ? 700 : 400}
              fontStyle={run.italic ? 'italic' : 'normal'}>{run.text}</tspan>)}
          </text>
          {runs.map((run, i) => run.underline && <rect key={i} x={run.x} y={y + underline.offset * em}
            width={run.width} height={underline.thickness * em} />)}
        </g>)}
      </g>
    </g>
  }
  const tube = <rect x={0} y={0} width={width} height={height} rx={stock.tubeCornerRadius} />
  const cap = <circle cx={capX} cy={height / 2} r={diameter / 2} />
  const description = (piece: Piece) => layout[piece].lines.map(line => line.text).join(', ') || 'blank'
  return <svg role="img" aria-label={`Tube ${description('tube')}. Cap ${description('cap')}.`}
    className="pair" viewBox={`0 0 ${capLeft + diameter} ${height}`}>
    <defs>
      <clipPath id={uid + '-tube'}>{tube}</clipPath>
      <clipPath id={uid + '-cap'}>{cap}</clipPath>
    </defs>
    <g className="paper">
      <g className={layout.tube.issues.length ? 'problem' : ''}>{tube}</g>
      <g className={layout.cap.issues.length ? 'problem' : ''}>{cap}</g>
    </g>
    {text('tube', width / 2)}
    {text('cap', capX)}
  </svg>
}

export function Preview({ layout, showExamples }: PreviewProps) {
  const problems = (['tube', 'cap'] as const).filter(piece => layout[piece].issues.length)
  const populated = Number(!!layout.tube.points) + Number(!!layout.cap.points)

  return <section className="panel preview" aria-label="Live preview">
    <h2 className="preview-head"><span className="live-dot" />Live preview</h2>
    <div className="canvas">
      <Pair layout={layout} showExamples={showExamples} />
    </div>
    <div className="preview-info row">
      <span className={'fit-status row' + (problems.length ? ' caution' : '')} role="status">
        {problems.length ? <><TriangleAlert /> Check {problems.join(' and ')} text</>
          : populated ? <><CircleCheck />{populated === 2 ? 'Tube and cap fit' : 'Text fits'}</> : 'No text yet'}
      </span>
      <div className="metrics row">
        <span>Arial</span>
        <span>Tube <b>{layout.tube.points ? formatPoints(layout.tube.points) : 'blank'}</b></span>
        <span>Cap <b>{layout.cap.points ? formatPoints(layout.cap.points) : 'blank'}</b></span>
      </div>
    </div>
  </section>
}

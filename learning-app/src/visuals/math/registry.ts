import { createElement, Fragment } from 'react'
import type { ComponentType } from 'react'
import annotations from '../../../content/annotations/visuals.json'
import { UnitCircle } from './UnitCircle'
import { OneSidedLimits } from './OneSidedLimits'
import { SecantTangent } from './SecantTangent'
import { RiemannArea } from './RiemannArea'
import { RotationWasher } from './RotationWasher'
import { DoubleIntegralSlices } from './DoubleIntegralSlices'
import { PolarArea } from './PolarArea'
import { LagrangeTangency } from './LagrangeTangency'
import { MatrixRowColumn } from './MatrixRowColumn'
import { Eigenvector } from './Eigenvector'
import { BayesTree } from './BayesTree'
import { JointDensity } from './JointDensity'
import { MethodFlows } from './MethodFlows'
import { TriangleExtrema } from './TriangleExtrema'
import { SequenceSeries } from './SequenceSeries'
import { CurveGeometry } from './CurveGeometry'
import { ProbChartAnim } from './ProbChartAnim'
import { TaylorApprox } from './TaylorApprox'
import { MeanValueTheorem } from './MeanValueTheorem'
import { ArcAndInverseTrig } from './ArcAndInverseTrig'
import { OdeSlopeField } from './OdeSlopeField'
import { GradientAndGreen } from './GradientAndGreen'
import { FourierWaves } from './FourierWaves'
import { LinearGeometry } from './LinearGeometry'
import { ProbExpectationMle } from './ProbExpectationMle'

export type MathVisualId =
  | 'unit-circle' | 'one-sided-limits' | 'secant-tangent' | 'riemann-area'
  | 'rotation-washer' | 'double-integral-slices' | 'polar-area' | 'lagrange-tangency'
  | 'matrix-row-column' | 'eigenvector' | 'bayes-tree' | 'joint-density'
  | 'method-flows' | 'triangle-extrema'
  | 'sequence-series' | 'curve-geometry' | 'prob-chart-anim'
  | 'taylor-approx' | 'mean-value-theorem' | 'arc-and-inverse-trig' | 'ode-slope-field'
  | 'gradient-and-green' | 'fourier-waves' | 'linear-geometry' | 'prob-expectation-mle'

export interface SourceAnchor {
  documentId: string
  line: number
}

export interface MathVisualEntry {
  id: MathVisualId
  title: string
  summary: string
  formula: string
  scope: 'math' | '301'
  lectures: (SourceAnchor & { lessonId: string })[]
  questions: { questionId: string; source: SourceAnchor; review?: SourceAnchor }[]
}

export interface MathLabContext {
  entry: MathVisualEntry
  phase: 'lesson' | 'review'
  lessonId?: string
  questionId?: string
  source?: SourceAnchor
  onReviewPreset?: (questionId: string) => void
}

export const mathVisuals: readonly MathVisualEntry[] = annotations.math as MathVisualEntry[]

/** Register a lab using its annotation ID. The mount supplies the active lesson or exercise preset. */
export const mathLabComponents: Readonly<Record<MathVisualId, ComponentType<MathLabContext>>> = {
  'unit-circle': UnitCircle,
  'one-sided-limits': OneSidedLimits,
  'secant-tangent': SecantTangent,
  'riemann-area': RiemannArea,
  'rotation-washer': RotationWasher,
  'double-integral-slices': DoubleIntegralSlices,
  'polar-area': PolarArea,
  'lagrange-tangency': LagrangeTangency,
  'matrix-row-column': MatrixRowColumn,
  'eigenvector': Eigenvector,
  'bayes-tree': BayesTree,
  'joint-density': JointDensity,
  'method-flows': MethodFlows,
  'triangle-extrema': TriangleExtrema,
  'sequence-series': SequenceSeries,
  'curve-geometry': CurveGeometry,
  'prob-chart-anim': ProbChartAnim,
  'taylor-approx': TaylorApprox,
  'mean-value-theorem': MeanValueTheorem,
  'arc-and-inverse-trig': ArcAndInverseTrig,
  'ode-slope-field': OdeSlopeField,
  'gradient-and-green': GradientAndGreen,
  'fourier-waves': FourierWaves,
  'linear-geometry': LinearGeometry,
  'prob-expectation-mle': ProbExpectationMle,
}

export function labHref(visualId: MathVisualId, questionId?: string) {
  return `#/lectures/lab/${visualId}${questionId ? '/' + questionId : ''}`
}

interface MathVisualSlotsProps {
  lessonId?: string
  questionId?: string
  documentId?: string
  visualId?: string
  line?: number
  phase?: MathLabContext['phase']
  onReviewPreset?: MathLabContext['onReviewPreset']
}

export function MathVisualSlots({ lessonId, questionId, documentId, line, visualId, phase, onReviewPreset }: MathVisualSlotsProps) {
  const mode = phase ?? (questionId ? 'review' : 'lesson')
  if (mode !== 'review' && mode !== 'lesson') return null
  const matches = mathVisuals.flatMap(entry => {
    if (visualId && visualId !== entry.id) return []
    if (mode === 'review') {
      const ref = entry.questions.find(item => item.questionId === questionId)
      return ref ? [{ entry, source: ref.review ?? ref.source }] : []
    }
    const source = entry.lectures.find(anchor =>
      (lessonId ? anchor.lessonId === lessonId : anchor.documentId === documentId)
      && (line === undefined || anchor.line === line),
    )
    return source ? [{ entry, source }] : []
  })
  return createElement(Fragment, null, matches.map(({ entry, source }) => {
    const Lab = mathLabComponents[entry.id]
    return createElement('div', { key: `${entry.id}/${mode}/${questionId ?? ''}`, id: `lab-${entry.id}`,
      'data-math-lab': entry.id, className: 'math-lab-slot', tabIndex: -1 },
      createElement(Lab, { entry, phase: mode, lessonId, questionId, source, onReviewPreset }),
    )
  }))
}

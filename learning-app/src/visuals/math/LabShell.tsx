import { memo, useEffect, useId, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent, ReactNode, SVGProps } from 'react'
import katex from 'katex'
import { formatHandwrittenTex } from '../../../scripts/content/handwritten-tex.mjs'
import { useDemoPlayback } from '../useDemoPlayback'
import { clamp } from './exact'
import type { MathLabContext } from './registry'
import './math.css'

type Mode = MathLabContext['phase']
type Point = { x: number; y: number }

export function useLabMode(context: MathLabContext, defaultQuestionId?: string) {
  const commonPreset = defaultQuestionId ?? context.entry.questions[0]?.questionId
  const [mode, setMode] = useState<Mode>(context.entry.questions.length ? context.phase : 'lesson')
  const [questionId, setQuestionId] = useState(context.questionId ?? commonPreset)
  return { mode, questionId, setMode, setQuestionId }
}

function questionLabel(id: string) {
  const [, group, code] = id.split('.')
  const label = id.slice(id.lastIndexOf('.') + 1).toUpperCase()
  if (group === 'mock') return `${code === '301' ? '数一' : '数二'} ${label}`
  if (group === 'diag') return `摸底 ${label}`
  return `第 ${group.slice(1)} 关 ${label}`
}

interface LabShellProps {
  context: MathLabContext
  selection: ReturnType<typeof useLabMode>
  prompt: string
  formula: string | readonly string[]
  summary: string
  controls: ReactNode
  onReset: () => void
  onPresetChange?: (mode: Mode, questionId?: string) => void
  demo?: { playing: boolean; onToggle: () => void; label?: string; pause?: () => void }
  children: ReactNode
}

const LabFormula = memo(function LabFormula({ tex }: { tex: string }) {
  return <div className="lab-formula"
    dangerouslySetInnerHTML={{ __html: katex.renderToString(formatHandwrittenTex(tex), { trust: false, throwOnError: false }) }} />
})

export function LabShell({ context, selection, prompt, formula, summary, controls, onReset, onPresetChange, demo, children }: LabShellProps) {
  const { entry, lessonId, source, onReviewPreset } = context
  const { mode, questionId, setMode, setQuestionId } = selection
  const titleId = useId()
  const promptId = useId()
  const lecture = entry.lectures[0]
  const returnTo = lessonId && source ? `#/lectures/lab/${entry.id}${mode === 'review' && questionId ? '/' + questionId : ''}` : ''
  const exerciseHref = questionId && `#/practice/${questionId.slice(0, questionId.lastIndexOf('.'))}/${questionId}${returnTo ? '?return=' + encodeURIComponent(returnTo) : ''}`
  const formulas = typeof formula === 'string' ? [formula] : formula
  const pause = demo?.pause
  const pauseOnInteraction = {
    onPointerDownCapture: pause,
    onClickCapture: pause,
    onChangeCapture: pause,
    onKeyDownCapture: (event: KeyboardEvent) => { if (event.key !== 'Tab') pause?.() },
  }

  useEffect(() => {
    if (mode === 'review' && questionId) onReviewPreset?.(questionId)
  }, [mode, questionId, onReviewPreset])

  function select(nextMode: Mode, nextQuestionId = questionId) {
    pause?.()
    if (nextMode === mode && nextQuestionId === questionId) return
    setMode(nextMode)
    setQuestionId(nextQuestionId)
    onPresetChange?.(nextMode, nextQuestionId)
  }

  return <section className="math-lab" aria-labelledby={titleId} aria-describedby={promptId}
    data-lab-mode={mode} data-lab-playing={demo?.playing}>
    <header className="math-lab-heading">
      <h3 id={titleId}>{entry.title}</h3>
      <p id={promptId}><strong>先用眼睛看一个问题</strong><br />{prompt}</p>
    </header>
    <div className="lab-toolbar">
      <div className="lab-switch" role="group" aria-label="实验模式">
        <button type="button" aria-pressed={mode === 'lesson'} onClick={() => select('lesson')}>讲义例题</button>
        {entry.questions.length > 0 && <button type="button" aria-pressed={mode === 'review'} onClick={() => select('review')}>原题演练</button>}
      </div>
      <div className="lab-actions">
        {demo && <button className="lab-demo" type="button" aria-pressed={demo.playing} onClick={demo.onToggle}>
          {demo.playing ? '⏸ 暂停' : demo.label ?? '▶ 播放演示'}
        </button>}
        <button className="lab-reset" type="button" onClick={() => { pause?.(); onReset() }}>重置实验</button>
      </div>
    </div>
    {mode === 'review' && questionId && (entry.questions.length > 1
      ? <label className="lab-preset-select">原题预设
        <select value={questionId} onPointerDown={pause} onChange={event => select('review', event.currentTarget.value)}>
          {entry.questions.map(({ questionId: id }) => <option key={id} value={id}>{questionLabel(id)}</option>)}
        </select>
      </label>
      : <p className="lab-preset-label">原题预设 · {questionLabel(questionId)}</p>)}
    <div className="lab-diagram" {...pauseOnInteraction}>{children}</div>
    <div className="lab-controls" {...pauseOnInteraction}>{controls}</div>
    <div className="lab-formulas" aria-label="实时公式">
      {formulas.map((tex, index) => <LabFormula key={index} tex={tex} />)}
    </div>
    <p className="lab-summary" data-lab-summary role="status" aria-live={demo?.playing ? 'off' : 'polite'} aria-atomic="true">{summary}</p>
    <div className="lab-links">
      {mode === 'review' && questionId && exerciseHref && <a className="text-link" href={exerciseHref}>做原题 · {questionLabel(questionId)}</a>}
      {context.phase === 'review' && !lessonId && lecture && <a className="text-link" href={`#/lectures/lab/${entry.id}`}>回讲义看图</a>}
    </div>
  </section>
}

interface LabTabsProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
  children?: ReactNode
}

export function LabTabs<T extends string>({ label, value, options, onChange, children }: LabTabsProps<T>) {
  const id = useId()
  const selected = options.findIndex(option => option.value === value)
  const panel = `${id}-panel`
  return <>
    <div className="lab-switch lab-tabs" role="tablist" aria-label={label}>
      {options.map((option, index) => <button key={option.value} id={`${id}-${index}`} type="button" role="tab"
        aria-selected={index === selected} aria-controls={children === undefined ? undefined : panel}
        tabIndex={index === selected ? 0 : -1} onClick={() => onChange(option.value)} onKeyDown={event => {
          let next: number
          switch (event.key) {
            case 'ArrowLeft': next = (index + options.length - 1) % options.length; break
            case 'ArrowRight': next = (index + 1) % options.length; break
            case 'Home': next = 0; break
            case 'End': next = options.length - 1; break
            default: return
          }
          event.preventDefault()
          onChange(options[next].value)
          document.getElementById(`${id}-${next}`)?.focus()
        }}>{option.label}</button>)}
    </div>
    {children !== undefined && <div className="lab-tab-panel" role="tabpanel" id={panel} aria-labelledby={`${id}-${selected}`}>
      {children}
    </div>}
  </>
}

interface RangeProps {
  label: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
}

export function snapValue(value: number, min: number, max: number, step: number) {
  const digits = Math.max(String(min).split('.')[1]?.length ?? 0, String(step).split('.')[1]?.length ?? 0)
  const snapped = min + Math.round((clamp(value, min, max) - min) / step) * step
  return clamp(Number(snapped.toFixed(digits)), min, max)
}

export function advanceSweep(value: number, target: number, step: number, unitsPerSecond: number, elapsedMs: number) {
  const steps = Math.max(1, Math.round(elapsedMs * unitsPerSecond / (1000 * step)))
  const next = value + Math.sign(target - value) * steps * step
  return snapValue(next, Math.min(value, target), Math.max(value, target), step)
}

interface LabSweep {
  value: number
  onChange: (value: number) => void
  start: number
  end: number
  step: number
  unitsPerSecond: number
}

export function useLabSweep({ value, onChange, start, end, step, unitsPerSecond }: LabSweep) {
  const intervalMs = Math.max(32, 1000 * step / unitsPerSecond)
  return useDemoPlayback({
    intervalMs,
    reducedMotionIntervalMs: Math.max(240, intervalMs),
    finished: value === end,
    onStep: elapsedMs => onChange(advanceSweep(value, end, step, unitsPerSecond, elapsedMs)),
    onRestart: () => onChange(start),
  })
}

export function LabRange({ label, min, max, step, value, onChange }: RangeProps) {
  const slider = useId()
  const [draft, setDraft] = useState<{ text: string; base: number }>()
  function save(text: string) {
    const parsed = Number(text)
    if (text.trim() && Number.isFinite(parsed)) onChange(snapValue(parsed, min, max, step))
  }
  return <div className="lab-range">
    <label htmlFor={slider}>{label}</label>
    <input id={slider} type="range" min={min} max={max} step={step} value={value}
      onChange={event => { setDraft(undefined); onChange(event.currentTarget.valueAsNumber) }} />
    <input aria-label={`${label}（数值）`} type="number" min={min} max={max} step={step}
      value={draft?.base === value ? draft.text : value}
      onChange={event => {
        const text = event.currentTarget.value
        const parsed = event.currentTarget.valueAsNumber
        if (Number.isFinite(parsed) && parsed >= min && parsed <= max) {
          const next = snapValue(parsed, min, max, step)
          onChange(next)
          setDraft({ text, base: next })
        } else {
          setDraft({ text, base: value })
        }
      }}
      onBlur={event => { save(event.currentTarget.value); setDraft(undefined) }}
      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur() }} />
  </div>
}

export function createPlot(xMin: number, xMax: number, yMin: number, yMax: number, width = 480, height = 300, padding = 32) {
  const xScale = (width - 2 * padding) / (xMax - xMin)
  const yScale = (height - 2 * padding) / (yMax - yMin)
  return {
    xMin, xMax, yMin, yMax, width, height, padding,
    x: (x: number) => padding + (x - xMin) * xScale,
    y: (y: number) => height - padding - (y - yMin) * yScale,
    math: ({ x, y }: Point): Point => ({
      x: xMin + (x - padding) / xScale,
      y: yMin + (height - padding - y) / yScale,
    }),
  }
}

export type LabPlot = ReturnType<typeof createPlot>

export function curvePath(plot: LabPlot, fn: (x: number) => number, begin: number, end: number, samples = 90) {
  return Array.from({ length: samples + 1 }, (_, index) => {
    const x = begin + (end - begin) * (index / samples)
    return `${index === 0 ? 'M' : 'L'}${plot.x(x).toFixed(2)},${plot.y(fn(x)).toFixed(2)}`
  }).join(' ')
}

interface LabSvgProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  title: string
  description: string
  width?: number
  height?: number
}

export function LabSvg({ title, description, width = 480, height = 300, className, children, ...props }: LabSvgProps) {
  const titleId = useId()
  const descriptionId = useId()
  return <svg {...props} role="img" aria-labelledby={titleId} aria-describedby={descriptionId}
    className={`lab-svg${className ? ' ' + className : ''}`} viewBox={`0 0 ${width} ${height}`}>
    <title id={titleId}>{title}</title>
    <desc id={descriptionId}>{description}</desc>
    {children}
  </svg>
}

export function LabAxes({ plot, xTicks = [], yTicks = [] }: { plot: LabPlot; xTicks?: number[]; yTicks?: number[] }) {
  const { x, y, xMin, xMax, yMin, yMax } = plot
  const xAxis = y(clamp(0, yMin, yMax))
  const yAxis = x(clamp(0, xMin, xMax))
  return <g aria-hidden="true">
    {xTicks.filter(tick => tick !== 0).map(tick => <g key={tick}>
      <path className="lab-grid" d={`M${x(tick)} ${y(yMin)}V${y(yMax)}`} />
      <path className="lab-axis" d={`M${x(tick)} ${xAxis - 4}v8`} />
      <text className="lab-tick" x={x(tick)} y={xAxis + 17} textAnchor="middle">{tick}</text>
    </g>)}
    {yTicks.filter(tick => tick !== 0).map(tick => <g key={tick}>
      <path className="lab-grid" d={`M${x(xMin)} ${y(tick)}H${x(xMax)}`} />
      <path className="lab-axis" d={`M${yAxis - 4} ${y(tick)}h8`} />
      <text className="lab-tick" x={yAxis - 8} y={y(tick) + 4} textAnchor="end">{tick}</text>
    </g>)}
    <path className="lab-axis" d={`M${x(xMin)} ${xAxis}H${x(xMax) + 5}
      m-6 -4 6 4-6 4 M${yAxis} ${y(yMin)}V${y(yMax) - 5}m-4 6 4-6 4 6`} />
    <text className="lab-label" x={x(xMax) + 10} y={xAxis + 5}>x</text>
    <text className="lab-label" x={yAxis + 10} y={y(yMax) - 6}>y</text>
  </g>
}

export function useSvgDrag(onDrag: (point: Point, handle: string) => void) {
  const active = useRef<{ id: number; handle: string }>(undefined)
  function move(event: PointerEvent<SVGElement>, svg: SVGSVGElement, handle: string) {
    const matrix = svg.getScreenCTM()
    if (matrix) onDrag(new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse()), handle)
  }
  function stop(event: PointerEvent<SVGSVGElement>) {
    if (active.current?.id !== event.pointerId) return
    active.current = undefined
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
  }
  return {
    svg: {
      onPointerMove(event: PointerEvent<SVGSVGElement>) {
        if (active.current?.id === event.pointerId) move(event, event.currentTarget, active.current.handle)
      },
      onPointerUp: stop,
      onPointerCancel: stop,
      onLostPointerCapture: stop,
    },
    handle(handle: string) {
      return {
        onPointerDown(event: PointerEvent<SVGElement>) {
          const svg = event.currentTarget.ownerSVGElement
          if (!svg || active.current || event.button !== 0) return
          event.preventDefault()
          active.current = { handle, id: event.pointerId }
          svg.setPointerCapture(event.pointerId)
          move(event, svg, handle)
        },
      }
    },
  }
}

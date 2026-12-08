import { useId } from 'react'
import type { KeyboardEvent, ReactNode, SVGProps } from 'react'
import katex from 'katex'
import { formatHandwrittenTex } from '../../../scripts/content/handwritten-tex.mjs'
import { useDemoPlayback } from '../useDemoPlayback'
import type { CsLabContext } from './registry'

interface CsLabShellProps {
  context: CsLabContext
  prompt: string
  formula: string | readonly string[]
  summary: string
  controls?: ReactNode
  onReset: () => void
  onStep?: () => void
  stepDisabled?: boolean
  stepLabel?: string
  children: ReactNode
}

export function CsLabShell({ context, prompt, formula, summary, controls, onReset, onStep, stepDisabled, stepLabel = '下一步', children }: CsLabShellProps) {
  const titleId = useId()
  const promptId = useId()
  const formulas = typeof formula === 'string' ? [formula] : formula
  const { playing, onToggle, pause } = useDemoPlayback({
    intervalMs: 900,
    finished: !onStep || Boolean(stepDisabled),
    onStep: () => onStep?.(),
    onRestart: onReset,
  })
  const pauseOnInteraction = {
    onClickCapture: pause,
    onPointerDownCapture: pause,
    onChangeCapture: pause,
    onKeyDownCapture: (event: KeyboardEvent<HTMLDivElement>) => {
      if (event.key !== 'Tab') pause()
    },
  }

  return <section className="cs-lab" aria-labelledby={titleId} aria-describedby={promptId}>
    <header className="cs-lab-heading">
      <h3 id={titleId}>{context.entry.title}</h3>
      <p id={promptId}><strong>先用眼睛看一个问题</strong><br />{prompt}</p>
    </header>
    {controls && <div className="cs-controls" {...pauseOnInteraction}>{controls}</div>}
    <div className="cs-toolbar">
      {onStep && <>
        <button className="cs-primary" type="button" disabled={stepDisabled}
          onClick={() => { pause(); onStep() }}>{stepLabel}</button>
        <button type="button" aria-pressed={playing} onClick={onToggle}>{playing ? '⏸ 暂停' : '▶ 自动演示'}</button>
      </>}
      <button className="cs-reset" type="button" onClick={() => { pause(); onReset() }}>重置实验</button>
    </div>
    <div className="cs-diagram" {...pauseOnInteraction}>{children}</div>
    <div className="cs-formulas" role="group" aria-label="实时公式" data-cs-formulas>
      {formulas.map((tex, index) => <div key={index} className="cs-formula"
        dangerouslySetInnerHTML={{ __html: katex.renderToString(formatHandwrittenTex(tex), { trust: false, throwOnError: false }) }} />)}
    </div>
    <p className="cs-summary" data-cs-summary role="status" aria-atomic="true">{summary}</p>
  </section>
}

interface ChoiceProps<T extends string> {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange: (value: T) => void
}

export function CsChoice<T extends string>({ label, value, options, onChange }: ChoiceProps<T>) {
  return <div className="cs-choices" role="group" aria-label={label}>
    {options.map(option => <button key={option.value} type="button" aria-pressed={option.value === value}
      onClick={() => onChange(option.value)}>{option.label}</button>)}
  </div>
}

export function CsTabs<T extends string>({ label, value, options, onChange, children }: ChoiceProps<T> & { children?: ReactNode }) {
  const id = useId()
  const selected = options.findIndex(option => option.value === value)
  const panel = `${id}-panel`
  return <>
    <div className="cs-choices cs-tabs" role="tablist" aria-label={label}>
      {options.map((option, index) => <button key={option.value} id={`${id}-${index}`} type="button" role="tab"
        aria-selected={index === selected} aria-controls={children === undefined ? undefined : panel} tabIndex={index === selected ? 0 : -1}
        onClick={() => onChange(option.value)} onKeyDown={event => {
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
    {children !== undefined && <div className="cs-tab-panel" id={panel} role="tabpanel" aria-labelledby={`${id}-${selected}`}>
      {children}
    </div>}
  </>
}

interface CsSvgProps extends Omit<SVGProps<SVGSVGElement>, 'width' | 'height'> {
  title: string
  description?: string
  width?: number
  height?: number
}

export function CsSvg({ title, description, width = 640, height = 300, className, children, ...props }: CsSvgProps) {
  const titleId = useId()
  const descriptionId = useId()
  return <svg {...props} className={className ? `cs-svg ${className}` : 'cs-svg'} role="img"
    aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined} viewBox={`0 0 ${width} ${height}`}>
    <title id={titleId}>{title}</title>
    {description && <desc id={descriptionId}>{description}</desc>}
    {children}
  </svg>
}

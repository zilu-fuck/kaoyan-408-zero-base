import type { ReactNode } from 'react'
import { useId } from 'react'
import './essays.css'

export const ink = '#343b35'
export const paper = '#fffcf5'

export function Illustration({ title, description, caption, viewBox = '0 0 960 440', children }: {
  title: string
  description: string
  caption: string
  viewBox?: string
  children: ReactNode
}) {
  const id = useId()
  return <figure className="essay-figure">
    <div className="essay-scroll" tabIndex={0} aria-label="可按方向键横向查看插画">
      <svg className="essay-illustration" viewBox={viewBox} role="img" aria-labelledby={id + '-title ' + id + '-desc'}>
        <title id={id + '-title'}>{title}</title>
        <desc id={id + '-desc'}>{description}</desc>
        <rect width="100%" height="100%" rx="12" fill="#f6f0e3" />
        <g stroke={ink} strokeWidth="2.7" strokeLinecap="round" strokeLinejoin="round">
          {children}
        </g>
      </svg>
    </div>
    <figcaption>{caption}</figcaption>
  </figure>
}

export function PanelRoom({ x, children }: { x: number; children: ReactNode }) {
  return <g transform={`translate(${x} 23)`}>
    <rect width="446" height="365" rx="9" fill={paper} />
    <path d="M1.5 211H444.5V355Q444.5 363.5 438 363.5H9Q1.5 363.5 1.5 356Z" fill="#ebe6d9" stroke="none" />
    <path d="M2 211H444 M2 218H444" stroke="#d5ccba" strokeWidth="1.5" />
    <g stroke="#b4ae9a" strokeWidth="1.45">
      <rect x="151" y="24" width="146" height="115" rx="3" fill="#e9eee6" />
      <rect x="159" y="32" width="130" height="99" fill="#edf0e8" />
      <path d="M224 32v99M160 78h128 M145 140h159" />
      <path d="M171 56l13-13m-12 23 22-22m42 81 27-28m3 19 11-11" stroke="#c4ccc0" />
      <path d="M164 124q20-19 38-12m32 14q23-23 50-19" fill="none" stroke="#d6ddd0" />
    </g>
    {children}
  </g>
}

export function Student({ x, y, turn = 1, expression = 'focus', coat = '#6b8a7b', bob = false, lean = 0 }: {
  x: number
  y: number
  turn?: 1 | -1
  expression?: 'focus' | 'down' | 'frown' | 'listen'
  coat?: string
  bob?: boolean
  lean?: number
}) {
  return <g transform={`translate(${x} ${y}) scale(${turn} 1) rotate(${lean} 0 36)`}>
    <path d="M-33 117l3-25q3-21 20-26l11-4 15 3q12 2 18 13l13 39Z" fill={coat} />
    <path d="M-11 57q4 7 1 14l11 18 16-14-6-7-2-15" fill="#eedac2" />
    <path d="m-8 67 9 22-13-7-4-14m30 2-13 19 15-4 4-12" fill="#f8f0e2" strokeWidth="1.7" />
    <path d="M-22 90q-7 15-7 27m47-23q13 8 15 23" fill="none" strokeWidth="1.55" opacity=".65" />
    <path d="M-16 34q-5-21 12-26 16-6 25 7 5 7 5 18l6 10-7 3q-2 17-12 19Q0 67-11 58l-6-15Z" fill="#f0dcc6" />
    {bob
      ? <path d="M-18 48q-19-15-13-36Q-29-2-7-6q26-4 34 19l1 11q-10-1-15-15-10 12-24 17l-1 21 7 15q-16 5-25-2 12-3 12-12Z" fill="#515448" />
      : <path d="M-17 43q-14-10-11-26 0-10 8-15Q-7-6 8-1l3-5q7 5 8 11l8 1q5 11-2 17Q18 18 16 10q-7 10-25 13l-2 11-3-3Z" fill="#59564a" />}
    <path d="M-19 29q-9-5-9 5 2 8 8 9m-2-10 2 3" fill="#ecd6ba" strokeWidth="1.6" />
    <path d="M14 30q6-3 9-.5m-4 4v3" fill="none" strokeWidth="1.65" />
    {expression === 'frown'
      ? <path d="M14 52q4-5 9-3m-10-21 9 2" fill="none" strokeWidth="1.8" />
      : expression === 'down'
        ? <path d="m14 51 8-2m-9-22 8 2" fill="none" strokeWidth="1.75" />
        : expression === 'listen'
          ? <path d="M14 50q5 2 8-1" fill="none" strokeWidth="1.6" />
          : <path d="m15 51 8-1" fill="none" strokeWidth="1.6" />}
    <path d="M-14 11q6-7 16-8m-23 18q5-11 15-8" fill="none" stroke="#989384" strokeWidth="1.4" opacity=".72" />
  </g>
}

export function DeskTop() {
  return <g>
    <path d="M65 213H378L424 265 22 265Z" fill="#ddd0b4" />
    <path d="M22 265H424V280H22Z" fill="#ac9776" />
    <path d="M42 280h18l-5 67H45zM386 280h18l-3 67h-12z" fill="#bba988" />
    <g stroke="#bbab8b" strokeWidth="1.4" fill="none">
      <path d="M79 224h50m-21 6h96m37-8h93m-37 10h57m-293 23h78m228-7h25m-64 8h75M27 272h391" />
      <path d="M47 302l-1 36m351-45 3 42" />
    </g>
  </g>
}

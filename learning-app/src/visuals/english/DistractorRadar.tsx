import { useId, useState } from 'react'
import type { Progress } from '../../types'
import grammar from '../../../content/annotations/workshop-grammar.json'

type Distractor = typeof grammar.distractors[number]
const cx = 225, cy = 157, radius = 105

function point(index: number, distance: number) {
  const theta = index * Math.PI / 3
  return { x: cx + Math.sin(theta) * distance, y: cy - Math.cos(theta) * distance }
}

function ring(distance: number) {
  return grammar.distractors.map((_, index) => {
    const { x, y } = point(index, distance)
    return `${x},${y}`
  }).join(' ')
}

function Radar({ counts, active, onSelect }: { counts: number[]; active: number; onSelect: (axis: number) => void }) {
  const id = useId()
  const scale = Math.max(...counts, 1)
  const personal = counts.map((value, index) => {
    const { x, y } = point(index, radius * value / scale)
    return `${x},${y}`
  }).join(' ')
  return <svg className="distractor-radar" viewBox="0 0 450 314" role="group" aria-labelledby={id + '-title'}>
    <title id={id + '-title'}>六类干扰项雷达图，点标签看原题示例</title>
    {[.25, .5, .75, 1].map(level => <polygon key={level} points={ring(radius * level)} className="radar-ring" />)}
    {grammar.distractors.map((axis, index) => {
      const { x, y } = point(index, radius)
      return <line key={axis.name} x1={cx} y1={cy} x2={x} y2={y} className="radar-axis" />
    })}
    {counts.some(Boolean) && <polygon points={personal} className="radar-personal" />}
    {grammar.distractors.map((axis, index) => {
      const { x, y } = point(index, radius + 19)
      const name = counts[index] ? `${axis.name} ${counts[index]}` : axis.name
      const choose = () => onSelect(index)
      return <g key={axis.name} role="button" tabIndex={0} aria-label={axis.name + '，错题数 ' + counts[index]}
        aria-pressed={active === index} className="radar-axis-button" transform={`translate(${x} ${y})`}
        onClick={choose} onKeyDown={event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); choose() } }}>
        <rect x="-51" y="-22" width="102" height="44" rx="9" />
        <text y="5" textAnchor="middle">{name}</text>
      </g>
    })}
  </svg>
}

function WordLine({ source, highlight, checked, selected, onToggle }: {
  source: string
  highlight: string
  checked: boolean
  selected: number[]
  onToggle: (index: number) => void
}) {
  const focus = source.indexOf(highlight)
  return <p lang="en" className="distractor-words">
    {Array.from(source.matchAll(/\S+/g), (match, number) => {
      const offset = match.index
      const marked = checked && offset < focus + highlight.length && offset + match[0].length > focus
      return <span key={number}>
        <button type="button" aria-pressed={selected.includes(number)} data-evidence={marked} onClick={() => onToggle(number)}>{match[0]}</button>{' '}
      </span>
    })}
  </p>
}

function Compare({ sample }: { sample: Distractor }) {
  const [reveal, setReveal] = useState(false)
  const [original, setOriginal] = useState<number[]>([])
  const [decoy, setDecoy] = useState<number[]>([])
  const toggle = (list: number[], index: number) => list.includes(index) ? list.filter(item => item !== index) : [...list, index]
  return <div className="radar-example">
    <h3>{sample.name}</h3>
    <p>点出原文和错项里改变意思的词，再看讲解。</p>
    <div className="distractor-compare">
      <section><strong>原文</strong><WordLine source={sample.original} highlight={sample.from} checked={reveal}
        selected={original} onToggle={index => setOriginal(toggle(original, index))} />{reveal && <p>{sample.translation}</p>}</section>
      <section><strong>干扰项</strong><WordLine source={sample.decoy} highlight={sample.to} checked={reveal}
        selected={decoy} onToggle={index => setDecoy(toggle(decoy, index))} />{reveal && <p>{sample.decoyTranslation}</p>}</section>
    </div>
    <div className="workshop-buttons"><button type="button" aria-expanded={reveal} onClick={() => setReveal(!reveal)}>{reveal ? '收起讲解' : '核对改动'}</button></div>
    {reveal && <div className="workshop-answer"><p>{sample.explanation}</p></div>}
    <a href={`#/lectures/en.reading/en.reading.s08/${sample.line}`}>查看原讲义</a>
  </div>
}

export function DistractorRadar({ mistakes }: { mistakes: Progress['mistakes'] }) {
  const [active, setActive] = useState(0)
  const counts = grammar.distractors.map(axis => Object.values(mistakes).filter(record => record.reasons.includes(axis.name)).length)
  return <section className="workshop-card">
    <h2>六种干扰项</h2>
    <div className="radar-layout">
      <div>
        <Radar counts={counts} active={active} onSelect={setActive} />
        <div className="workshop-buttons radar-index" aria-label="选择干扰项">
          {grammar.distractors.map((axis, index) => <button type="button" key={axis.name}
            aria-pressed={active === index} onClick={() => setActive(index)}>{axis.name}{counts[index] ? ` ${counts[index]}` : ''}</button>)}
        </div>
        <p className="radar-readout">{counts.some(Boolean)
          ? '错题本已有标记。图上数字是按错因标记的题目数。'
          : '点击图上任一项，可以先做练习。'}</p>
      </div>
      <Compare sample={grammar.distractors[active]} key={active} />
    </div>
  </section>
}

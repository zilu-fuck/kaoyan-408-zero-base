import { useState } from 'react'
import grammar from '../../../content/annotations/workshop-grammar.json'

const times = ['现在', '过去', '将来']
const aspects = ['一般', '进行', '完成']
const points = [315, 182, 472]
const aspectDescription = ['在参考时间看发生的动作、事实或习惯。', '参考时间落在动作正在进行的那一段里。', '站在参考时间回望，看截至那时发生过什么。']

function Timeline({ time, aspect }: { time: number; aspect: number }) {
  const at = points[time]
  return <svg className="tense-timeline" viewBox="0 0 640 148" role="img"
    aria-label={times[time] + '时作参考点。' + aspectDescription[aspect]}>
    <title>{times[time]}{aspects[aspect]}式的时间线</title>
    <path d="M39 92H596l-9-6m9 6-9 6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M315 84v16" stroke="currentColor" strokeWidth="1.2" />
    <text x="315" y="122" textAnchor="middle" fill="currentColor" fontSize="16">现在</text>
    <text x="45" y="122" fill="currentColor" fontSize="16">过去</text>
    <text x="590" y="122" textAnchor="end" fill="currentColor" fontSize="16">将来</text>
    <path d={`M${at} 39v53`} stroke="var(--accent)" strokeWidth="1.8" strokeDasharray="4 4" />
    <circle cx={at} cy="92" r="5.5" fill="var(--surface)" stroke="var(--accent)" strokeWidth="2" />
    <text x={at} y="28" textAnchor="middle" fill="var(--accent)" fontSize="17" fontWeight="700">参考点</text>
    {aspect === 0 && <circle cx={at} cy="64" r="6" fill="var(--rust)" />}
    {aspect === 1 && <>
      <rect x={at - 65} y="56" width="130" height="14" rx="7" fill="var(--accent-soft)" stroke="var(--accent)" />
      <path d={`M${at - 53} 65h106`} stroke="var(--accent)" strokeWidth="2" strokeDasharray="5 5" />
    </>}
    {aspect === 2 && <>
      <path d={`M${at - 110} 63h108m-105 0 8-5m-8 5 8 5`} fill="none" stroke="var(--rust)" strokeWidth="2" />
      <circle cx={at - 118} cy="63" r="4" fill="var(--rust)" />
    </>}
  </svg>
}

export function NineTenseGrid() {
  const [selected, setSelected] = useState(0)
  const active = grammar.tenses[selected]
  const time = Math.floor(selected / aspects.length)
  const aspect = selected % aspects.length
  const verbAt = active.basic.indexOf(active.predicate)
  return <section className="workshop-card">
    <h2>时态九格</h2>
    <p>先选所在的时间，再选怎样看这次动作。</p>
    <table className="tense-matrix">
      <thead><tr><td />{aspects.map(name => <th scope="col" key={name}>{name}</th>)}</tr></thead>
      <tbody>{times.map((name, row) => <tr key={name}>
        <th scope="row">{name}</th>
        {aspects.map((aspectName, col) => {
          const cell = row * aspects.length + col
          return <td key={aspectName}><button type="button" onClick={() => setSelected(cell)} aria-pressed={selected === cell}
            aria-label={name + aspectName + ' ' + grammar.tenses[cell].predicate}><span lang="en">{grammar.tenses[cell].predicate}</span></button></td>
        })}
      </tr>)}</tbody>
    </table>
    <Timeline time={time} aspect={aspect} />
    <div className="workshop-answer" aria-live="polite">
      <p className="workshop-english" lang="en">{active.basic.slice(0, verbAt)}<mark>{active.predicate}</mark>{active.basic.slice(verbAt + active.predicate.length)}</p>
      <p>{active.translation} {aspectDescription[aspect]}</p>
      <p lang="en" className="workshop-english">{active.upgrade}</p>
      <p>{active.explanation}</p>
    </div>
    <a href={`#/lectures/en.grammar/en.grammar.s03/${active.line}`}>查看这行原讲义</a>
  </section>
}

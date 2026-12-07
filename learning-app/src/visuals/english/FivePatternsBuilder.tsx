import { useState } from 'react'
import grammar from '../../../content/annotations/workshop-grammar.json'

type Pattern = typeof grammar.patterns[number]
const explanation = ['“谁怎么样”已经说清。', '动作后回答“核对什么”。', 'seems 后面说钥匙看起来怎么样。', 'me 说借给谁，a pen 说借什么。', 'the door 是受影响的对象，open 说门保持什么样。']

function PatternPuzzle({ pattern, note }: { pattern: Pattern; note: string }) {
  const [placed, setPlaced] = useState<string[]>([])
  const [feedback, setFeedback] = useState('')
  const finished = placed.length === pattern.slots.length
  const next = pattern.slots[placed.length]
  const wordChoices = [...pattern.slots.slice(1)].reverse().concat(pattern.slots[0])
  function choose(word: string) {
    if (!next) return
    if (next.value !== word) {
      setFeedback(`这一格是${next.label}，再挑一块。`)
      return
    }
    setPlaced([...placed, word])
    setFeedback('')
  }
  return <>
    <ol className="word-slots" aria-label={pattern.type + '积木槽'}>
      {pattern.slots.map((slot, index) => <li key={slot.label} data-filled={Boolean(placed[index])}>
        <small>{slot.label}</small><span lang="en">{placed[index] || '…'}</span>
      </li>)}
    </ol>
    <div className="workshop-buttons" aria-label="可用的词块">
      {wordChoices.map(({ value }) => <button type="button" lang="en" key={value} disabled={placed.includes(value)} onClick={() => choose(value)}>{value}</button>)}
      <button type="button" onClick={() => { setPlaced([]); setFeedback('') }}>重新拼</button>
    </div>
    {feedback && <p className="workshop-feedback" role="status">{feedback}</p>}
    {finished && <div className="workshop-answer" role="status">
      <p>{pattern.basic}</p><p>{note}</p>
      <details><summary>放回修饰，读原讲义升级句</summary><p>{pattern.upgraded}</p></details>
    </div>}
    <a href={`#/lectures/en.grammar/en.grammar.s02/${pattern.line}`}>查看语法讲义 L{pattern.line}</a>
  </>
}

function PutExample() {
  const [placed, setPlaced] = useState(false)
  return <details className="workshop-note">
    <summary>put 为什么还差一块？</summary>
    <p lang="en" className="workshop-english">She put the key {placed && <mark>on the shelf</mark>}{placed ? '.' : '…'}</p>
    <p>{placed ? 'on the shelf 交代钥匙放在哪里，这句话才完整。' : '说清了谁放、放什么。还要说明放到哪里。'}</p>
    <button type="button" lang="en" onClick={() => setPlaced(!placed)} aria-pressed={placed}>on the shelf</button>
  </details>
}

export function FivePatternsBuilder() {
  const [selected, setSelected] = useState(0)
  const pattern = grammar.patterns[selected]
  return <section className="workshop-card">
    <h2>五大句型积木</h2>
    <div className="workshop-buttons" aria-label="切换句型">
      {grammar.patterns.map((item, index) => <button type="button" key={item.type} aria-pressed={selected === index}
        onClick={() => setSelected(index)}>{item.type}</button>)}
    </div>
    <p>按顺序挑词，拼出一句完整的话。</p>
    <PatternPuzzle key={pattern.type} pattern={pattern} note={explanation[selected]} />
    <details className="workshop-note">
      <summary>对照双宾语和宾语补足语</summary>
      <p><span lang="en">May lent me a pen.</span> 两块各有一个任务。<span lang="en">me</span> 是收到笔的人，<span lang="en">a pen</span> 是借出的东西。</p>
      <p><span lang="en">We kept the door open.</span> <span lang="en">open</span> 说的是门的状态。把两块连起来问，就是 <span lang="en">the door was open</span>。</p>
    </details>
    <PutExample />
  </section>
}

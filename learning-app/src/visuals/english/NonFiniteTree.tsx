import { useState } from 'react'
import grammar from '../../../content/annotations/workshop-grammar.json'

type NonFiniteCase = {
  title: string
  sentence: string
  evidence: string
  line: number
  groups: string[]
  finite: string
  relation: string
  owners: string[]
  owner: string
}

const lessons = grammar.nonFinite
const regular: NonFiniteCase[] = [
  {
    title: 'to do 说目的', sentence: lessons[0].sentence, evidence: lessons[0].explanation, line: 99,
    groups: ['To reach', 'work', 'keeps'], finite: 'keeps', relation: '谁要方便上夜班的读者？',
    owners: ['the library', 'readers', 'a desk'], owner: 'the library',
  },
  {
    title: 'to do 说想做的事', sentence: lessons[1].sentence, evidence: lessons[1].explanation, line: 100,
    groups: ['hope', 'to stay', 'to see'], finite: 'hope', relation: '谁希望留下？',
    owners: ['the interns', 'the trial'], owner: 'the interns',
  },
  {
    title: 'doing 当一件事', sentence: lessons[2].sentence, evidence: lessons[2].explanation, line: 101,
    groups: ['Reading', 'helps', 'notice'], finite: 'helps', relation: '哪件事有帮助？',
    owners: ['Reading the instructions aloud', 'the warning on the last page'], owner: 'Reading the instructions aloud',
  },
  {
    title: 'doing 交代伴随动作', sentence: lessons[3].sentence, evidence: lessons[3].explanation, line: 102,
    groups: ['Waiting', 'phoned', 'working'], finite: 'phoned', relation: '句首 Waiting 说谁在等？',
    owners: ['Sam', 'the students'], owner: 'Sam',
  },
  {
    title: 'done 交代被动背景', sentence: lessons[4].sentence, evidence: lessons[4].explanation, line: 103,
    groups: ['Asked', 'found', 'described'], finite: 'described', relation: '句首 Asked 说谁被问？',
    owners: ['the keys', 'the guard', 'the owner'], owner: 'the guard',
  },
]

const cases = [
  ...regular,
  ...['has seen', 'was seen'].map(phrase => ({
    title: phrase, sentence: phrase, evidence: grammar.finiteExceptions.text.replace(/^\*\*【[^】]+】\*\*\s*/, ''), line: 95,
    groups: ['seen', phrase, phrase.split(' ')[0]], finite: phrase, relation: '原句里，这两词怎样看？',
    owners: ['连成一串谓语', '单把 seen 当作修饰语'], owner: '连成一串谓语',
  })),
]

function TreePractice({ item }: { item: NonFiniteCase }) {
  const [finite, setFinite] = useState('')
  const [owner, setOwner] = useState('')
  const identified = finite === item.finite
  const completed = owner === item.owner
  return <>
    <p className="workshop-english workshop-quote" lang="en">{item.sentence}</p>
    <div className="nonfinite-tree">
      <section className="tree-node">
        <h3>哪一整串动词在给主句报时？</h3>
        <div className="workshop-buttons">
          {item.groups.map(group => <button type="button" key={group} lang="en" aria-pressed={finite === group}
            onClick={() => { setFinite(group); setOwner('') }}>{group}</button>)}
        </div>
        {finite && <p className="workshop-feedback" role="status">{identified ? '圈住这一整串，再看剩下的部分。' : '试想把这句话改成过去时，哪一串会变？'}</p>}
      </section>
      {identified && <section className="tree-node">
        <h3>{item.relation}</h3>
        <div className="workshop-buttons">
          {item.owners.map(option => <button type="button" key={option} aria-pressed={owner === option} onClick={() => setOwner(option)}>{option}</button>)}
        </div>
        {owner && !completed && <p className="workshop-feedback" role="status">先把剩下的动作接回句中，读一句完整的话再选。</p>}
      </section>}
      {completed && <div className="workshop-answer" role="status"><p>{item.evidence}</p></div>}
    </div>
    <a href={`#/lectures/en.grammar/en.grammar.s05/${item.line}`}>查看非谓语原讲义</a>
  </>
}

export function NonFiniteTree() {
  const [selected, setSelected] = useState(0)
  return <section className="workshop-card">
    <h2>非谓语判定树</h2>
    <div className="workshop-buttons" aria-label="选择原例">
      {cases.map((item, index) => <button type="button" key={item.title} aria-pressed={selected === index}
        onClick={() => setSelected(index)}>{item.title}</button>)}
    </div>
    <TreePractice key={selected} item={cases[selected]} />
  </section>
}

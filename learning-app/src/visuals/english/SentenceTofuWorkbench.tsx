import { useState } from 'react'
import type { Progress, SentenceProgress, UpdateProgress } from '../../types'
import type { WorkshopSentence } from './types'

const names = ['找谓语', '留主干', '放回修饰', '直译', '顺译']
const noProgress: SentenceProgress = { translation: '', stages: [] }
const activeLayer = [1, 2, 3, 4, 5]

function selectedIndices(value?: string) {
  return value ? value.split(' | ').map(piece => Number(piece.split(':')[0])).filter(Number.isFinite) : []
}

function Compiled({ html }: { html: string }) {
  if (!html) return null
  return <div className="workshop-fragment" dangerouslySetInnerHTML={{ __html: html }} />
}

function SentenceExercise({ sentence, saved, update }: { sentence: WorkshopSentence; saved: SentenceProgress; update: UpdateProgress }) {
  const [layers, setLayers] = useState(saved.stages)
  const [translation, setTranslation] = useState(saved.translation)
  const [activeModifier, setActiveModifier] = useState<number>()
  const [feedback, setFeedback] = useState('')
  const tokens = Array.from(sentence.original.matchAll(/\S+|\s+/g), match => ({ text: match[0], start: match.index, end: match.index + match[0].length }))
  const picked = selectedIndices(saved.predicate)
  const spans = sentence.segments
  const modifiers = spans.filter(span => span.kind === 'modifier')

  const touches = (token: typeof tokens[number], span: typeof spans[number]) => token.start < span.end && token.end > span.start
  const predicateWords = (token: typeof tokens[number]) => spans.some(span => span.kind === 'predicate' && span.label.startsWith('主句谓语') && touches(token, span))

  function useEntry(action: (draft: SentenceProgress) => void) {
    return update(progress => {
      const draft = progress.sentences[sentence.id] ?? { translation: '', stages: [] }
      action(draft)
      progress.sentences[sentence.id] = draft
    })
  }

  function toggleWord(index: number) {
    void useEntry(draft => {
      const indices = new Set(selectedIndices(draft.predicate))
      if (indices.has(index)) indices.delete(index)
      else indices.add(index)
      draft.predicate = tokens.filter(token => indices.has(token.start)).map(token => `${token.start}:${token.text}`).join(' | ')
    })
  }

  async function reveal(layer: number) {
    if (layers.includes(layer)) {
      setLayers(current => current.filter(item => item !== layer))
      if (layer === 3) setActiveModifier(undefined)
      return
    }
    const savedNow = await useEntry(draft => {
      const words = new Set(selectedIndices(draft.predicate))
      if (!draft.first && !draft.stages.length && (words.size || draft.translation.trim())) {
        draft.first = { predicate: tokens.filter(token => words.has(token.start)).map(token => token.text).join(' … '),
          translation: draft.translation, at: Date.now() }
      }
      if (!draft.stages.includes(layer)) draft.stages.push(layer)
    })
    if (!savedNow) return
    setLayers(current => current.includes(layer) ? current : [...current, layer])
    if (layer === 1 && picked.length) {
      const expected = tokens.filter(token => token.text.trim() && predicateWords(token)).map(token => token.start)
      setFeedback(expected.length === picked.length && expected.every(index => picked.includes(index))
        ? '主句的报时词都找到了。' : '对照双线与原句，再看看哪一串动词在给主句报时。')
    }
  }

  const sourceHref = sentence.group === 'lecture'
    ? `#/lectures/source/en.sentences/${sentence.line}`
    : `#/practice/en.l1/en.l1.q${sentence.number}`

  function tokenParts(token: typeof tokens[number]) {
    const visible = spans.filter(span => layers.includes(span.kind === 'main' ? 2 : span.kind === 'predicate' ? 1 : 3) && touches(token, span))
    const points = [...new Set([token.start, token.end, ...visible.flatMap(span => [Math.max(token.start, span.start), Math.min(token.end, span.end)])])].sort((a, b) => a - b)
    return points.slice(0, -1).map((start, index) => {
      const end = points[index + 1]
      const active = visible.filter(span => span.start <= start && span.end >= end)
      const marked = active.some(span => span.kind === 'modifier')
      const focused = activeModifier !== undefined && active.includes(modifiers[activeModifier])
      const markers = layers.includes(3) ? modifiers.flatMap((span, i) => span.start === start ? [i + 1] : []) : []
      return <span key={start}>
        {markers.map(marker => <sup key={marker} className="sentence-num" aria-hidden="true">{marker}</sup>)}
        <span
          data-main={active.some(span => span.kind === 'main')}
          data-predicate={active.some(span => span.kind === 'predicate')}
          data-frame={marked}
          data-focused={focused}>{sentence.original.slice(start, end)}</span>
      </span>
    })
  }

  return <article className="workshop-card sentence-card">
    <h2>{sentence.title}</h2>
    <p>先点出主句里能报时的词，可以选多处，再写下自己的译文。</p>
    <p className="sentence-source" lang="en" aria-label="原句">
      {tokens.map(token =>
        <span className="sentence-unit" key={token.start}>
          {token.text.trim()
            ? <button type="button" onClick={() => toggleWord(token.start)} aria-pressed={picked.includes(token.start)}
              aria-label={token.text}
              title={layers.includes(1) ? spans.filter(span => span.kind === 'predicate' && touches(token, span)).map(span => span.label).join('、') : undefined}>{tokenParts(token)}</button>
            : tokenParts(token)}
        </span>
      )}
    </p>
    {layers.includes(1) && <div className="sentence-predicate-list">
      <p><span className="predicate-key">双线</span>标出动词串。主句里的 {spans.filter(span => span.kind === 'predicate' && span.label.startsWith('主句谓语'))
        .map(span => sentence.original.slice(span.start, span.end)).join(' … ')} 负责报时。</p>
      {sentence.restored && <p>还原读法 <span className="workshop-english" lang="en">{sentence.restored}</span></p>}
      {feedback && <p className="workshop-feedback" role="status">{feedback}</p>}
    </div>}
    <label className="workshop-label">我的译文
      <textarea rows={3} maxLength={4000} value={translation}
        onChange={event => {
          const value = event.currentTarget.value
          setTranslation(value)
          void useEntry(draft => { draft.translation = value })
        }} />
    </label>

    <div className="workshop-buttons sentence-control" aria-label="切换拆解层">
      {activeLayer.map((layer, index) => <button key={layer} type="button" aria-pressed={layers.includes(layer)}
        onClick={() => void reveal(layer)}>{names[index]}</button>)}
    </div>
    {layers.includes(2) && <section className="workshop-answer"><h3>主干</h3><Compiled html={sentence.main} /></section>}
    {layers.includes(3) && <section className="workshop-answer"><h3>修饰块</h3>
      <div className="workshop-buttons modifier-legend">
        {modifiers.map((span, index) => <button type="button" key={index} aria-pressed={activeModifier === index}
          onClick={() => setActiveModifier(activeModifier === index ? undefined : index)}>{index + 1} · {span.label}</button>)}
      </div>
      <Compiled html={sentence.chunks} />
    </section>}
    {(layers.includes(4) || layers.includes(5)) && <div className="sentence-translations">
      {layers.includes(4) && <section className="workshop-answer"><h3>直译</h3><Compiled html={sentence.literal} /></section>}
      {layers.includes(5) && <section className="workshop-answer"><h3>顺译</h3><Compiled html={sentence.natural} /></section>}
    </div>}
    {layers.length > 0 && (sentence.words || sentence.criteria || sentence.notes) && <details className="workshop-note">
      <summary>{sentence.group === 'lecture' ? '读句时容易踩的坑' : '生词与采分点'}</summary>
      <Compiled html={sentence.words} /><Compiled html={sentence.criteria} /><Compiled html={sentence.notes} />
    </details>}
    <a href={sourceHref}>回到原文</a>
  </article>
}

export function SentenceTofuWorkbench({ sentences, progress, update, initialGroup = 'lecture', initialNumber = 1 }: {
  sentences: WorkshopSentence[]
  progress: Progress['sentences']
  update: UpdateProgress
  initialGroup?: WorkshopSentence['group']
  initialNumber?: number
}) {
  const [group, setGroup] = useState(initialGroup)
  const [number, setNumber] = useState(initialNumber)
  const choices = sentences.filter(item => item.group === group)
  const current = choices.find(item => item.number === number) ?? choices[0]
  if (!current) return <p>暂未读到长难句教材。</p>
  const at = choices.indexOf(current)
  return <div className="sentence-workbench">
    <div className="workshop-toolbar">
      <div className="workshop-buttons" aria-label="拆句资料">
        <button type="button" aria-pressed={group === 'lecture'} onClick={() => { setGroup('lecture'); setNumber(1) }}>讲义示范 · 20 句</button>
        <button type="button" aria-pressed={group === 'practice'} onClick={() => { setGroup('practice'); setNumber(1) }}>第 1 关 · 20 句</button>
      </div>
      <label>跳到第 <select value={current.number} onChange={event => setNumber(Number(event.currentTarget.value))} aria-label="长难句编号">
        {choices.map(item => <option key={item.id} value={item.number}>{item.number}</option>)}
      </select> 句</label>
    </div>
    <SentenceExercise key={current.id} sentence={current} update={update} saved={progress[current.id] ?? noProgress} />
    <div className="workshop-buttons workshop-pager">
      <button type="button" disabled={at === 0} onClick={() => setNumber(choices[at - 1].number)}>上一句</button>
      <button type="button" disabled={at === choices.length - 1} onClick={() => setNumber(choices[at + 1].number)}>下一句</button>
    </div>
  </div>
}

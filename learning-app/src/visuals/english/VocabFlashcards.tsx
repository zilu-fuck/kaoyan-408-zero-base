import { useState } from 'react'
import type { Progress, ReviewSchedule, UpdateProgress } from '../../types'
import { localDay, updateReview } from '../../progress/calendar'
import type { RootCard, SenseCard, WordCard, WorkshopData } from './types'

type StudyCard = ({ kind: 'core' } & WordCard) | ({ kind: 'root' } & RootCard) | ({ kind: 'sense' } & SenseCard)
const reviews = [
  { stage: '第 1 天', action: '读完整例句，先猜这张卡在句里的意思。' },
  { stage: '第 2 天', action: '中文先遮住。在这个原句里说出意思。' },
  { stage: '第 4 天', action: '换一个语境，看看同一个词怎样用。' },
  { stage: '第 7 天', action: '看中文，写出英文搭配，再对照例句。' },
  { stage: '一周后复习', action: '看中文，试着说回英文搭配。' },
]

function meaningOptions(card: SenseCard): { key: 'common' | 'meaning'; text: string }[] {
  const options = [{ key: 'common' as const, text: card.common }, { key: 'meaning' as const, text: card.meaning }]
  return card.number % 2 === 0 ? options.reverse() : options
}

function RootBlocks({ card, revealed }: { card: RootCard; revealed: boolean }) {
  const [example, setExample] = useState(0)
  const [built, setBuilt] = useState<string[]>([])
  const source = card.examples[example]
  const [left, right] = source.split(/\s*=\s*|\s*→\s*/)
  const parts = left.split(' + ')
  return <>
    <div className="workshop-buttons" aria-label="词根例词">
      {card.examples.map((text, index) => <button key={text} type="button" aria-pressed={index === example}
        onClick={() => { setExample(index); setBuilt([]) }}>例词 {index + 1}</button>)}
    </div>
    <div className="root-puzzle">
      <div className="workshop-buttons" aria-label="选择词块">
        {parts.slice().reverse().map(part => <button type="button" lang="en" key={part}
          disabled={built.includes(part)} onClick={() => setBuilt([...built, part])}>{part}</button>)}
      </div>
      <p className="root-equation" role="status"><span lang="en">{built.length ? built.join(' + ') : '…'}</span>{revealed && <> {source.includes('→') ? '→' : '='} {right}</>}</p>
      {revealed && <ul className="root-source">{card.examples.map(text => <li key={text}>{text}</li>)}</ul>}
      {built.length > 0 && <button type="button" onClick={() => setBuilt([])}>重新拼</button>}
    </div>
  </>
}

function CoreFace({ card, step }: { card: WordCard; step: number }) {
  if (step >= 3) return <strong className="vocab-word">{card.meaning}</strong>
  return <>
    <strong className="vocab-word" lang="en">{card.word}</strong>
    <p className="vocab-pronunciation"><span lang="en">{card.ipa}</span> · {card.pos}</p>
    <p className="workshop-english" lang="en">{card.en}</p>
  </>
}

function ReviewCard({ card, schedule, today, update, onDone }: {
  card: StudyCard
  schedule: ReviewSchedule | undefined
  today: string
  update: UpdateProgress
  onDone: () => void
}) {
  const [revealed, setRevealed] = useState(false)
  const [meaningChoice, setMeaningChoice] = useState<'common' | 'meaning'>()
  const [practice, setPractice] = useState('')
  const [saving, setSaving] = useState(false)
  const step = Math.min(schedule?.step ?? 0, 4)
  const reviewedEarly = schedule && schedule.due > today
  const lesson = reviews[step]
  function save(result: ReviewSchedule['last']) {
    setSaving(true)
    void update(draft => {
      const current = draft.reviews[card.id]
      const day = localDay(Date.now(), draft.settings.timeZone)
      if (current && current.due > day) return
      draft.reviews[card.id] = updateReview(current, result, day)
    }).then(ok => {
      if (ok) onDone()
    }).finally(() => setSaving(false))
  }
  const section = card.kind === 'core' ? card.theme : card.kind === 'root' ? '词根积木' : '熟词僻义'
  const sourceLesson = card.kind === 'root' ? 2 : card.kind === 'sense' ? 3 : 4 + Math.floor((card.number - 1) / 25)
  let instruction = lesson.action
  if (card.kind === 'root') instruction = step >= 3 ? '写一个用到这个词根的词，再看原稿中的拼法。' : '选一个例词，把词块按顺序拼起来。'
  if (card.kind === 'sense') instruction = step >= 3 ? lesson.action : '读例句，选出这次用的是哪个意思。'
  return <article className="workshop-card vocab-card">
    <div className="vocab-meta"><span>{section} · {card.number}</span><span>{lesson.stage}</span></div>
    <p>{instruction}</p>
    {card.kind === 'core' && <CoreFace card={card} step={step} />}
    {card.kind === 'root' && <>
      <strong className="vocab-word">{step < 3 || revealed ? card.root : card.root.slice(card.root.indexOf(' ') + 1)}</strong>
      {(step < 3 || revealed) && <RootBlocks card={card} revealed={revealed} />}
    </>}
    {card.kind === 'sense' && (step >= 3
      ? <strong className="vocab-word">{card.meaning}</strong>
      : <>
        <strong className="vocab-word" lang="en">{card.word}</strong>
        <p className="workshop-english" lang="en">{card.en}</p>
        <div className="workshop-buttons">
          {meaningOptions(card).map(option => <button type="button" key={option.key}
            aria-pressed={meaningChoice === option.key} onClick={() => setMeaningChoice(option.key)}>{option.text}</button>)}
        </div>
      </>)}
    {step >= 2 && <label className="workshop-label">{step === 2 ? '换个场景，写自己的短句' : '写英文搭配'}
      <input lang="en" autoComplete="off" maxLength={200} value={practice} onChange={event => setPractice(event.currentTarget.value)} />
    </label>}
    {!revealed && <button type="button" className="button-primary" onClick={() => setRevealed(true)}>翻看卡背</button>}
    {revealed && card.kind !== 'root' && <div className="workshop-answer">
      <p><strong>{card.word} · {card.meaning}</strong></p>
      {card.kind === 'sense' && meaningChoice && <p role="status">{meaningChoice === 'meaning' ? '本句词义选对了。' : '读回整个句子，留意这里的搭配。'}</p>}
      <p className="workshop-english" lang="en">{card.en}</p><p>{card.zh}</p>
      {card.kind === 'core' && step === 2 && <p>用原句检查你写的新句。意思和搭配可以相同，人物或场景可以换。</p>}
    </div>}
    {revealed && <div className="workshop-buttons">
      {reviewedEarly
        ? <p>这张卡下次复习在 {schedule.due}。</p>
        : <><button type="button" disabled={saving} onClick={() => save('again')}>明天再来一次</button>
          <button type="button" className="button-primary" disabled={saving} onClick={() => save('known')}>记住了</button></>}
    </div>}
    <a href={`#/lectures/en.vocab/en.vocab.s${String(sourceLesson).padStart(2, '0')}/${card.line}`}>回词汇讲义</a>
  </article>
}

export function VocabFlashcards({ data, progress, update }: {
  data: Pick<WorkshopData, 'words' | 'roots' | 'senses'>
  progress: Pick<Progress, 'reviews' | 'settings'>
  update: UpdateProgress
}) {
  const [category, setCategory] = useState('due')
  const [selected, setSelected] = useState('')
  const today = localDay(Date.now(), progress.settings.timeZone)
  const themes = Array.from(new Set(data.words.map(card => card.theme)))
  const all: StudyCard[] = [
    ...data.words.map(card => ({ ...card, kind: 'core' as const })),
    ...data.roots.map(card => ({ ...card, kind: 'root' as const })),
    ...data.senses.map(card => ({ ...card, kind: 'sense' as const })),
  ]
  const covered = all.filter(card => progress.reviews[card.id])
  const due = covered.filter(card => progress.reviews[card.id].due <= today)
  const available = all.filter(card => !progress.reviews[card.id])
  const queue = category === 'due'
    ? [...due, ...available]
    : all.filter(card => category === 'root' ? card.kind === 'root'
      : category === 'sense' ? card.kind === 'sense' : card.kind === 'core' && card.theme === category)
  const active = queue.find(card => card.id === selected) ?? queue[0]
  const at = active ? queue.indexOf(active) : -1
  return <div>
    <div className="workshop-toolbar">
      <label>词卡队列 <select value={category} onChange={event => { setCategory(event.currentTarget.value); setSelected('') }}>
        <option value="due">今日到期与新卡</option>
        <optgroup label="核心词 · 8 个主题">{themes.map(theme => <option value={theme} key={theme}>{theme}</option>)}</optgroup>
        <option value="root">词根积木 · 20 张</option>
        <option value="sense">熟词僻义 · 30 张</option>
      </select></label>
      <p>到期 {due.length} 张 · 新卡 {available.length} 张</p>
    </div>
    {active
      ? <ReviewCard key={active.id} card={active} schedule={progress.reviews[active.id]} today={today} update={update}
        onDone={() => setSelected(queue[at + 1]?.id ?? '')} />
      : <p className="workshop-card">这一组今天已经复习完了。</p>}
    {active && <div className="workshop-buttons workshop-pager">
      <button type="button" disabled={at === 0} onClick={() => setSelected(queue[at - 1].id)}>上一张</button>
      <label><span className="visually-hidden">跳到词卡</span><select value={active.id} aria-label="跳到词卡" onChange={event => setSelected(event.currentTarget.value)}>
        {queue.map((card, index) => <option value={card.id} key={card.id}>{index + 1} / {queue.length}</option>)}
      </select></label>
      <button type="button" disabled={at === queue.length - 1} onClick={() => setSelected(queue[at + 1].id)}>下一张</button>
    </div>}
  </div>
}

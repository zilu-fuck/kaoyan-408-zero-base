import { useId, useLayoutEffect, useState } from 'react'
import type { Location, Passage, PromptQuestion, Translation } from '../types'
import { PassageReader, SourceHtml } from '../reader'
import { EssayFigure } from '../visuals/essays'

function WrittenAnswer({ value, label, math, code, onChange }: { value: string; label: string; math: boolean; code: boolean; onChange: (text: string) => void }) {
  const [draft, setDraft] = useState(value)
  const editor = useId()
  return <div className="answer-field">
    <label htmlFor={editor}>{label}</label>
    {math
      ? <input id={editor} type="text" value={draft} maxLength={256} autoComplete="off" spellCheck={false}
          onChange={(event) => { setDraft(event.target.value); onChange(event.target.value) }} />
      : <textarea id={editor} value={draft} rows={code ? 10 : 7} maxLength={20_000} spellCheck={code ? false : undefined}
          onChange={(event) => { setDraft(event.target.value); onChange(event.target.value) }} />}
  </div>
}

interface Props {
  question: PromptQuestion
  passage?: Passage
  translation?: Translation
  location?: Location
  answer?: string
  onAnswer?: (text: string) => void
  onQuestion?: (id: string) => void
  passageHidden?: boolean
  showSavedAnswer?: boolean
}

export function QuestionView({ question, passage, translation, location, answer = '', onAnswer, onQuestion, passageHidden, showSavedAnswer = false }: Props) {
  const field = useId()
  const code = question.scope === 'cs' && question.input === 'text'
  const options = question.options?.length ? question.options : passage?.options ?? []
  const [choice, setChoice] = useState(answer)
  useLayoutEffect(() => { setChoice(answer) }, [question.id, answer])

  function selectChoice(value: string) {
    setChoice(value)
    onAnswer?.(value)
  }
  return <div className={'question-layout' + (passage && !passageHidden ? ' with-passage' : '')}>
    {passage && !passageHidden && <div className="card question-passage">
      <PassageReader passage={passage} translation={translation} location={location} activeQuestion={question.id} onQuestion={onQuestion} />
      {!!passage.options?.length && <div className="option-bank">
        <h3>共用选项</h3>
        {passage.options.map((option) => <div key={option.key}><b>{option.key}</b> <SourceHtml html={option.html} /></div>)}
      </div>}
    </div>}
    <section className={'card question-card' + (code ? ' cs-written' : '')} id={'question-' + question.id} aria-labelledby={field} tabIndex={-1}>
      <header className="question-heading">
        <div><p className="muted question-section">{question.section}</p><h2 id={field}>{question.label}</h2></div>
        {question.max2 !== null && <small className="muted">{question.max2 / 2} 分</small>}
      </header>
      <SourceHtml html={question.prompt} />
      {question.figure && <EssayFigure {...question.figure} />}
      {!!options.length && (onAnswer
        ? <fieldset className="question-options">
          <legend className="sr-only">请选择一个选项</legend>
          {options.map((option) => <label key={option.key} className={choice === option.key ? 'chosen' : undefined}>
            <input type="radio" name={field} value={option.key} checked={choice === option.key} onChange={() => selectChoice(option.key)} />
            <b>{option.key}</b><SourceHtml html={option.html} />
          </label>)}
        </fieldset>
        : <div className="question-options">{options.map((option) => <div key={option.key} className={answer === option.key ? 'chosen' : undefined}><b>{option.key}</b><SourceHtml html={option.html} /></div>)}</div>)}
      {onAnswer && question.input !== 'letter' && <WrittenAnswer key={question.id} value={answer}
        label={question.input === 'math' ? '你的填空答案' : code ? '作答草稿（可写步骤或代码）' : '你的作答'}
        math={question.input === 'math'} code={code} onChange={onAnswer} />}
      {onAnswer && question.input === 'letter' && choice && <button className="link-button clear-answer" type="button" onClick={() => selectChoice('')}>取消选择</button>}
      {showSavedAnswer && <div className="saved-answer"><h3>你的作答</h3><p>{answer.trim() || '未作答'}</p></div>}
    </section>
  </div>
}

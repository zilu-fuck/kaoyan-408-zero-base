import { useMemo } from 'react'
import type { Attempt, Collection, PageProps, PromptPack, PromptQuestion, ReviewPack, ReviewQuestion } from '../types'
import { SourceHtml } from '../reader'
import { labHref, mathVisuals, MathVisualSlots } from '../visuals/math/registry'
import { CsVisualSlots } from '../visuals/cs/registry'
import { mistakeReasons, recordMistake } from '../progress'
import { useTutor, useTutorPageContext } from '../tutor/context'
import { TUTOR_PROMPTS } from '../tutor/types'
import type { TutorPageContext } from '../tutor/types'
import { diagnose } from './diagnosis'
import { saveMark, totalScore2 } from './grading'
import { QuestionView } from './QuestionView'
import { SelfAssessment } from './SelfAssessment'

export function examQuestionLink(collection: Collection, attempt: Attempt, questionId: string) {
  return '#/exam/' + collection.code + '/' + attempt.id + '/' + questionId
}

export function lessonLink(id: string) { return '#/lectures/' + id }

function stripHtml(html: string) {
  const node = document.createElement('div')
  node.innerHTML = html
  node.querySelectorAll('.katex-html').forEach((span) => span.remove())
  return node.textContent?.trim() ?? ''
}

export function firstLoss(question: ReviewQuestion, attempt: Attempt) {
  const score = attempt.scores[question.id]
  if (score?.status === 'blank') return '本题未作答'
  const lostCriterion = question.grade.criteria.find((criterion) => (score?.criteria?.[criterion.id] ?? 0) < criterion.max2)
  if (lostCriterion) return stripHtml(lostCriterion.html)
  for (const text of [question.hint, question.reason, question.pitfall]) {
    if (text) return stripHtml(text).slice(0, 150)
  }
  return '回到原文与参考答案核对依据'
}

function MarkBadge({ attempt, id }: { attempt: Attempt; id: string }) {
  const mark = attempt.scores[id]
  if (!mark) return null
  if (mark.status === 'rubric' || mark.status === 'review') return <span className="chip">待自评</span>
  return <span className="chip">{(mark.score2 ?? 0) / 2} / {(mark.max2 ?? 0) / 2} 分</span>
}

interface ReportProps extends Pick<PageProps, 'index' | 'progress' | 'update'> {
  collection: Collection
  attempt: Attempt
  prompt: PromptPack
  review: ReviewPack
  selected?: string
}

function reportQuestionContext(question: PromptQuestion, collection: Collection, attempt: Attempt,
  prompt: PromptPack, review: ReviewPack, loss?: string): TutorPageContext {
  const explanation = review.questions.find(({ id }) => id === question.id)
  const passage = prompt.passages.find(({ id }) => id === question.passage)
  return {
    examAttemptId: attempt.id,
    activeQuestion: {
      id: question.id, owner: collection.id, label: question.label, subject: collection.subject,
      knowledge: question.knowledge, domain: question.domain, prompt: question.prompt, userAnswer: attempt.answers[question.id],
      options: question.options?.length ? question.options : passage?.options,
      passage: explanation?.location?.html || passage?.html,
      answer: explanation?.answer, hint: explanation?.hint, work: explanation?.work,
      steps: explanation?.steps, review: explanation?.review, reason: explanation?.reason,
      pitfall: explanation?.pitfall, remediate: explanation?.remediate, source: explanation?.source, loss,
    },
  }
}

export default function ExamReport({ index, progress, update, collection, attempt, prompt, review, selected }: ReportProps) {
  const { openTutor } = useTutor()
  const pending = attempt.questionIds.filter((id) => ['rubric', 'review'].includes(attempt.scores[id]?.status))
  const question = prompt.questions.find(({ id }) => id === (selected ?? pending[0])) ?? prompt.questions[0]
  const explanation = review.questions.find(({ id }) => id === question.id)
  const passage = prompt.passages.find(({ id }) => id === question.passage)
  const translation = review.passages.find(({ id }) => id === question.passage)
  const currentMark = attempt.scores[question.id]
  const losses = useMemo(() => Object.fromEntries(review.questions.filter((entry) => {
    const mark = attempt.scores[entry.id]
    return mark?.max2 != null && mark.score2 !== null && mark.score2 < mark.max2
  }).map((entry) => [entry.id, firstLoss(entry, attempt)])), [attempt, review])
  const tutorPage = useMemo(() => reportQuestionContext(question, collection, attempt, prompt, review, losses[question.id]),
    [question, collection, attempt, prompt, review, losses])
  useTutorPageContext(tutorPage)
  const guesses = collection.code === 'cs-diag' ? attempt.questionIds.filter((id) => {
    const mistake = progress.mistakes[id]
    return mistake?.reasons.includes('猜对') &&
      mistake.history.some((run) => run.attemptId === attempt.id && run.correct && !run.independent)
  }) : []
  const diagnosis = attempt.status === 'complete' ? diagnose(attempt, collection, index, losses, guesses) : undefined

  function askAboutLoss(id: string) {
    const entry = prompt.questions.find(question => question.id === id)
    if (entry) openTutor(TUTOR_PROMPTS.steps, reportQuestionContext(entry, collection, attempt, prompt, review, losses[id]))
  }

  function selfAssess(values: Record<string, number>, alternate: boolean, confirmed: boolean) {
    if (!explanation) return
    const now = Date.now()
    void update((draft) => {
      const before = draft.attempts[attempt.id]
      const after = saveMark(before, question.id, explanation, values, now, alternate, confirmed)
      draft.attempts[after.id] = after
      if (after !== before) recordMistake(draft, after, question.id, now, { note: firstLoss(explanation, after) })
    })
  }

  function tag(reason: string) {
    const now = Date.now()
    void update((draft) => {
      const latest = draft.attempts[attempt.id]
      if (!latest || latest.status === 'in-progress') return
      recordMistake(draft, latest, question.id, now, { reasons: [reason], note: explanation ? firstLoss(explanation, latest) : '', force: true })
    })
  }

  return <div className="stack exam-report">
    <section className="card report-overview">
      <div><p className="muted">{attempt.status === 'complete' ? '已完成' : '已交卷 · 待自评'}</p>
        <h2>{totalScore2(attempt) / 2} <span>/ {(collection.max2 ?? 0) / 2} 分</span></h2>
        {pending.length > 0 && <p>当前得分含客观题和已评题，还有 {pending.length} 题待核对。</p>}
      </div>
      <div className="cluster">
        {pending.length > 0 && <a className="button button-primary" href={examQuestionLink(collection, attempt, pending[0])}>继续自评</a>}
        <button type="button" className="tutor-page-button" onClick={() => openTutor(TUTOR_PROMPTS.exam, { examAttemptId: attempt.id, activeQuestion: undefined })}>
          让老师帮我复盘这次失分
        </button>
      </div>
    </section>
    {diagnosis && <section className="card diagnosis" aria-labelledby="diagnosis-title">
      <h2 id="diagnosis-title">补课路线{diagnosis.band ? ' · ' + diagnosis.band : ''}</h2>
      {diagnosis.foundationPriority && <p className="status-message">前置基础低于 25 分，优先补 PRE01–PRE09。</p>}
      {diagnosis.plan && <p>{diagnosis.plan}</p>}
      {diagnosis.subjects && <div className="cs-score-breakdown">
        <h3>{collection.code === 'cs-diag' ? '五栏得分' : '分科得分率'}</h3>
        <dl>{diagnosis.subjects.map(({ domain, name, score2, max2, advice }) =>
          <div key={domain}>
            <dt>{name}</dt>
            <dd>{score2 / 2} / {max2 / 2} 分{collection.code !== 'cs-diag' && max2 > 0 && <> · {Math.round(score2 / max2 * 100)}%</>}</dd>
            {advice && <dd className="muted">{advice}</dd>}
          </div>
        )}</dl>
        {collection.code === 'cs-diag' && <>
          <p>隔一天盖住解析，限时 15 分钟复做错题和猜对题，每题写出中间状态。再换两道同主题题，记下五栏得分。</p>
          {diagnosis.band === '85–100 分' && <a className="button" href="#/exam/408-1">打开 408 模拟卷（一）</a>}
        </>}
      </div>}
      {collection.code === 'en-diag' && <label className="check-line">
        <input type="checkbox" checked={attempt.evidence?.['en.diag.q21'] === false} onChange={(event) => {
          const value = !event.target.checked
          void update((draft) => { const latest = draft.attempts[attempt.id]; if (latest) latest.evidence = { ...latest.evidence, 'en.diag.q21': value } })
        }} /> 阅读题做对了，但我说不出原文依据
      </label>}
      {diagnosis.routes.length ? <ul className="diagnosis-list">{diagnosis.routes.map((route, indexInList) => {
        const lesson = index.lessons.find(({ id }) => id === route.lessonId)
        return <li key={route.lessonId + '-' + indexInList}>
          <a href={lessonLink(route.lessonId)}>{lesson?.title ?? '打开补课小节'}</a>
          {route.lost2 !== undefined && route.lost2 > 0 && <span className="chip">失 {route.lost2 / 2} 分</span>}
          <p>{route.text}</p>
          {route.questionIds.map((id) => {
              const label = collection.questions.find((item) => item.id === id)?.label ?? id
              const labs = mathVisuals.filter(visual => visual.lectures.some(lecture => lecture.lessonId === route.lessonId)
                && visual.questions.some(ref => ref.questionId === id))
              return <div key={id} className="cluster">
                <a className="report-question-link" href={examQuestionLink(collection, attempt, id)}>{label}</a>
                {collection.code === 'cs-diag' && guesses.includes(id) && <span className="chip">猜对</span>}
                {losses[id] && <>
                  <span>{losses[id]}</span>
                  <button type="button" className="tutor-page-button" aria-label={`问老师复盘${label}`} onClick={() => askAboutLoss(id)}>问老师复盘这题</button>
                </>}
                {labs.map(lab => <a key={lab.id} className="button" href={labHref(lab.id, id)}>看图 · {label}</a>)}
              </div>
          })}
          {route.practice && <a className="button" href={'#/practice/' + route.practice.owner + '/' + route.practice.question}>做同类题</a>}
        </li>
      })}</ul> : <p>这份卷没有失分题。</p>}
      {diagnosis.sourceLine && <a href={'#/lectures/source/' + collection.id + '?line=' + diagnosis.sourceLine}>查看原卷诊断表</a>}
    </section>}

    <details className="card answer-sheet" open>
      <summary>答题卡 · 单题成绩</summary>
      <div className="answer-grid">{prompt.questions.map(({ id, label }) =>
        <a key={id} className="button answer-chip" href={examQuestionLink(collection, attempt, id)} aria-current={question.id === id ? 'page' : undefined}>{label}<MarkBadge attempt={attempt} id={id} /></a>)}</div>
    </details>
    <QuestionView key={question.id} question={question} passage={passage} translation={translation} location={explanation?.location}
      answer={attempt.answers[question.id]} onQuestion={(id) => { location.hash = examQuestionLink(collection, attempt, id) }} showSavedAnswer />
    {explanation && currentMark && <>
      <section className="card answer-review">
        <div className="cluster"><h2>参考答案</h2><MarkBadge attempt={attempt} id={question.id} />
          {losses[question.id] && <button type="button" className="tutor-page-button" onClick={() => openTutor(TUTOR_PROMPTS.steps, tutorPage)}>
            问老师复盘这题
          </button>}
        </div>
        <SourceHtml html={explanation.answer} />
        {explanation.review && <details><summary>{collection.subject === 'cs' ? '完整解析' : '完整解析与范文'}</summary><SourceHtml html={explanation.review} /></details>}
        <MathVisualSlots questionId={question.id} phase="review" />
        {collection.subject === 'cs' && <CsVisualSlots questionId={question.id} />}
        {explanation.source && <p><a href={'#/lectures/source/' + explanation.source.doc + '?line=' + explanation.source.line}>查看解析原文</a></p>}
        <div className="cluster">{explanation.remediate.map((id) => <a key={id} className="button" href={lessonLink(id)}>{index.lessons.find((lesson) => lesson.id === id)?.title ?? '回讲义补课'}</a>)}</div>
      </section>
      <SelfAssessment key={question.id} grade={explanation.grade} mark={currentMark} answer={attempt.answers[question.id] ?? ''} onScore={selfAssess} />
      <section className="card exam-mistake-tags"><h3>给这题记一个错因</h3>
        <div className="cluster">{mistakeReasons.map((reason) =>
          <button key={reason} type="button" aria-pressed={progress.mistakes[question.id]?.reasons.includes(reason) ?? false} onClick={() => tag(reason)}>{reason}</button>)}</div>
      </section>
    </>}
    {review.appendix && <details className="card"><summary>{collection.subject === 'cs' ? '全卷解析与附页' : '全卷速查与原文附页'}</summary><SourceHtml html={review.appendix} /></details>}
  </div>
}

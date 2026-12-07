import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { usePack } from '../data'
import { SourceHtml } from '../reader'
import { compatibleAttemptPack, recordMistake } from '../progress'
import { findTimedCollection, timedAttemptForRoute, timedAttempts } from '../tutor/exam-lock'
import type { Attempt, Collection, PageProps, PromptPack, ReviewPack } from '../types'
import { canEdit, freezeAttempt, makeClock, newAttempt, submitAttempt } from './grading'
import { QuestionView } from './QuestionView'
import './workroom.css'

const ExamReport = lazy(() => import('./ExamReport'))

function url(collection: Collection, attempt?: Attempt, questionId?: string) {
  return ['#/exam', collection.code, attempt?.id, questionId].filter(Boolean).join('/')
}

function clockText(remaining: number) {
  const seconds = Math.ceil(remaining / 1000)
  const minutes = Math.floor(seconds / 60)
  return [Math.floor(minutes / 60), minutes % 60, seconds % 60].map((value) => String(value).padStart(2, '0')).join(':')
}

function ExamList({ index, progress }: PageProps) {
  const timed = index.collections.filter((collection) => collection.code)
  const cs = timed.filter((collection) => collection.subject === 'cs')
  const otherSubjects = timed.filter((collection) => collection.subject !== 'cs')
  const featured = otherSubjects.filter((collection) => collection.code?.endsWith('diag') || collection.code === progress.settings.math || collection.code === progress.settings.english)
  const other = otherSubjects.filter((collection) => !featured.includes(collection))
  function card(collection: Collection) {
    const active = timedAttemptForRoute(progress, collection, index.packId, undefined, index.previousPackId)
    return <article key={collection.id} className="card paper-card">
      <p className="muted">{collection.minutes} 分钟 · {(collection.max2 ?? 0) / 2} 分 · {collection.questions.length} 题</p>
      <h2>{collection.title}</h2>
      <a className={active ? 'button button-primary' : 'button'} href={url(collection, active)}>{active ? active.frozenAt !== undefined ? '查看交卷结果' : '继续作答' : '打开试卷'}</a>
    </article>
  }
  return <div className="stack">
    <header className="page-heading"><h1>全真计时模考室</h1><p>用一次摸底找到起点，或按所选科目做一套完整卷。</p></header>
    <div className="paper-grid">{featured.map(card)}</div>
    {cs.length > 0 && <section className="stack"><h2>408</h2><div className="paper-grid">{cs.map(card)}</div></section>}
    {other.length > 0 && <details className="card"><summary>查看其他卷种</summary><div className="paper-grid">{other.map(card)}</div></details>}
  </div>
}

function PaperRoom(props: PageProps & { collection: Collection }) {
  const { collection, index, progress, update, segments } = props
  const [confirm, setConfirm] = useState(false)
  const [remaining, setRemaining] = useState(0)
  const [reportError, setReportError] = useState<string | null>(null)
  const [showReading, setShowReading] = useState(true)
  const [starting, setStarting] = useState(false)
  const confirmation = useRef<HTMLElement>(null)
  const requestedAttemptId = segments[1]
  const attempts = useMemo(() => timedAttempts(progress, collection), [progress, collection])
  const attempt = useMemo(() => timedAttemptForRoute(progress, collection, index.packId, requestedAttemptId, index.previousPackId),
    [progress, collection, index.packId, index.previousPackId, requestedAttemptId])
  const questionId = segments[2]
  const getContent = !attempt || compatibleAttemptPack(index, collection, attempt)
  const prompt = usePack<PromptPack>(getContent ? 'prompt/' + collection.id : undefined)
  const afterFreeze = Boolean(attempt && (attempt.status !== 'in-progress' || attempt.frozenAt !== undefined))
  const review = usePack<ReviewPack>(afterFreeze && getContent ? 'review/' + collection.id : undefined)
  const clock = useMemo(() => attempt?.deadlineAt ? makeClock(attempt.deadlineAt) : null, [attempt?.deadlineAt, attempt?.id])

  useEffect(() => {
    if (attempt && !requestedAttemptId) location.replace(url(collection, attempt, attempt.questionIds[0]))
  }, [attempt, collection, requestedAttemptId])

  useEffect(() => {
    if (!confirm) return
    confirmation.current?.scrollIntoView({ block: 'center' })
    confirmation.current?.focus({ preventScroll: true })
  }, [confirm])

  useEffect(() => {
    if (!questionId || !prompt.data) return
    const frame = requestAnimationFrame(() => {
      const target = document.getElementById('question-' + questionId)
      target?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(frame)
  }, [questionId, prompt.data])

  useEffect(() => {
    if (!clock || !attempt || afterFreeze || !getContent) return
    const id = attempt.id
    const expireAt = attempt.deadlineAt!
    let requested = false
    function tick() {
      const next = clock!()
      setRemaining(next)
      if (next > 0 || requested) return
      requested = true
      void update((draft) => {
        const latest = draft.attempts[id]
        if (latest) draft.attempts[id] = freezeAttempt(latest, expireAt)
      })
    }
    tick()
    const interval = window.setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    window.addEventListener('pageshow', tick)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
      window.removeEventListener('pageshow', tick)
      window.removeEventListener('focus', tick)
    }
  }, [afterFreeze, attempt?.id, clock, getContent, update])

  useEffect(() => {
    if (!review.data || !attempt || attempt.status !== 'in-progress' || attempt.frozenAt === undefined || !getContent) return
    const id = attempt.id
    const at = Date.now()
    const questions = review.data.questions
    if (attempt.questionIds.some((qid) => !questions.some((entry) => entry.id === qid))) {
      setReportError('评分资料不完整，答卷已保存。')
      return
    }
    void update((draft) => {
      const latest = draft.attempts[id]
      if (!latest || latest.status !== 'in-progress' || latest.frozenAt === undefined) return
      const scored = submitAttempt(latest, questions, at)
      draft.attempts[id] = scored
      for (const qid of scored.questionIds) {
        const mark = scored.scores[qid]
        recordMistake(draft, scored, qid, at, { note: mark.status === 'blank' ? '本题未作答' : '' })
      }
    })
  }, [attempt?.id, attempt?.status, attempt?.frozenAt, getContent, review.data, update])

  async function start() {
    if (!prompt.data || starting) return
    const initial = newAttempt(collection.id, index.packId, collection.questions.map(({ id }) => id), Date.now(), collection.minutes)
    setStarting(true)
    let selected = initial
    await update((draft) => {
      selected = timedAttemptForRoute(draft, collection, index.packId, undefined, index.previousPackId) ?? initial
      draft.attempts[selected.id] = selected
    })
    setStarting(false)
    location.hash = url(collection, selected, selected.questionIds[0])
  }

  function freeze() {
    if (!attempt) return
    const now = Date.now()
    const id = attempt.id
    setConfirm(false)
    void update((draft) => {
      const latest = draft.attempts[id]
      if (latest) draft.attempts[id] = freezeAttempt(latest, now)
    })
  }

  if (requestedAttemptId && !attempt) return <section className="empty-state"><h1>找不到这份答卷</h1><a className="button" href={url(collection)}>回试卷首页</a></section>
  if (attempt && !getContent) return <section className="card">
    <h1>{collection.title} · 历史答卷</h1>
    <p>这份答卷使用较早的教材。原作答和当时的分值已保留。</p>
    <ul>{attempt.questionIds.map((id) => <li key={id}>{id.split('.').at(-1)} · {attempt.answers[id] || '未作答'} · {(attempt.scores[id]?.score2 ?? 0) / 2} 分</li>)}</ul>
    <a className="button" href={url(collection)}>打开当前教材试卷</a>
  </section>
  if (!prompt.data) return <section className="card">
    <h1>{collection.title}</h1>
    {prompt.error ? <><p role="alert">{prompt.error}</p><button type="button" onClick={prompt.retry}>重新读取试卷</button></> : <p role="status">正在打开试卷…</p>}
  </section>
  const packet = prompt.data
  if (!attempt) return <div className="stack">
    <header className="page-heading"><a href="#/exam">返回模考室</a><h1>{collection.title}</h1></header>
    <section className="card">
      <p>{collection.minutes} 分钟 · {(collection.max2 ?? 0) / 2} 分 · {packet.questions.length} 题</p>
      <SourceHtml html={packet.intro} />
      <p>开始后按截止时间计时。关闭页面或电脑休眠，计时仍继续。</p>
      <button className="button-primary" type="button" disabled={starting} onClick={() => void start()}>开始计时</button>
    </section>
    {!!attempts.length && <section className="card"><h2>历史答卷</h2><ul className="exam-history">{attempts.map((previous) =>
      <li key={previous.id}><a href={url(collection, previous)}>{new Date(previous.startedAt).toLocaleString('zh-CN')}</a> · {previous.status === 'complete' ? '已完成' : previous.status === 'submitted' ? '待自评' : '作答中'}</li>)}</ul></section>}
  </div>
  if (afterFreeze) {
    return <div className="stack">
      <header className="page-heading"><a href={url(collection)}>试卷首页与历史</a><h1>{collection.title}</h1></header>
      {review.data && attempt.status !== 'in-progress'
        ? <Suspense fallback={<p role="status">正在打开成绩报告…</p>}>
          <ExamReport {...props} attempt={attempt} prompt={packet} review={review.data} selected={questionId} />
        </Suspense>
        : <section className="card" role="status">
          <h2>已交卷，作答已锁定</h2>
          {review.error || reportError
            ? <><p>{review.error || reportError}</p><button type="button" onClick={() => { setReportError(null); review.retry() }}>重新读取评分资料</button></>
            : <p>正在核算分数…</p>}
        </section>}
    </div>
  }

  const question = packet.questions.find(({ id }) => id === questionId) ?? packet.questions[0]
  const passage = packet.passages.find(({ id }) => id === question.passage)
  const position = packet.questions.indexOf(question)
  const answered = packet.questions.filter(({ id }) => (attempt.answers[id] ?? '').trim()).length
  const marked = attempt.flagged.includes(question.id)
  const jump = (id: string) => {
    if (attempt.questionIds.includes(id)) location.hash = url(collection, attempt, id)
  }
  return <div className="stack exam-live">
    <header className="card exam-clock">
      <div><a href="#/exam">模考室</a><h1>{collection.title}</h1></div>
      <div className="exam-clock-actions cluster">
        <span className={'clock-face' + (remaining > 0 && remaining <= 300_000 ? ' clock-low' : '')} role="timer" aria-label="剩余时间">{clockText(remaining)}</span>
        <button className="button-primary" type="button" onClick={() => setConfirm(true)}>交卷</button>
      </div>
    </header>
    {confirm && <section className="card submit-confirm" aria-labelledby="submit-confirm-title" tabIndex={-1} ref={confirmation}>
      <h2 id="submit-confirm-title">确认交卷</h2><p>已答 {answered} 题，剩 {packet.questions.length - answered} 题未答。交卷后会锁定作答。</p>
      <div className="cluster"><button type="button" onClick={() => setConfirm(false)}>继续作答</button><button className="button-primary" type="button" onClick={freeze}>确认交卷</button></div>
    </section>}
    <details className="card answer-sheet">
      <summary>答题卡 · 已答 {answered}/{packet.questions.length} · 标疑 {attempt.flagged.length}</summary>
      <div className="answer-grid">{packet.questions.map((entry) => {
        const hasAnswer = Boolean(attempt.answers[entry.id]?.trim())
        const flag = attempt.flagged.includes(entry.id)
        return <a className={'button answer-chip' + (hasAnswer ? ' answered' : '')} href={url(collection, attempt, entry.id)}
          key={entry.id} aria-current={question.id === entry.id ? 'page' : undefined}>
          {entry.label}<small>{flag ? '标疑' : hasAnswer ? '已答' : '待答'}</small>
        </a>
      })}</div>
    </details>
    <div className="cluster question-controls">
      {passage && <button type="button" aria-expanded={showReading} onClick={() => setShowReading(!showReading)}>{showReading ? '收起阅读原文' : '展开阅读原文'}</button>}
      <button type="button" aria-pressed={marked} onClick={() => {
        const now = Date.now()
        void update((draft) => {
          const latest = draft.attempts[attempt.id]
          if (!latest || !canEdit(latest, now)) return
          latest.flagged = latest.flagged.includes(question.id) ? latest.flagged.filter((id) => id !== question.id) : [...latest.flagged, question.id]
        })
      }}>{marked ? '取消标疑' : '标记疑问'}</button>
    </div>
    {position === 0 && packet.prelude && <details className="card section-directions"><summary>本部分要求</summary><SourceHtml html={packet.prelude} /></details>}
    <QuestionView key={attempt.id + '/' + question.id} question={question} passage={passage} passageHidden={!showReading} answer={attempt.answers[question.id]} onQuestion={jump}
      onAnswer={(text) => {
        const at = Date.now()
        void update((draft) => {
          const latest = draft.attempts[attempt.id]
          if (latest && canEdit(latest, at)) latest.answers[question.id] = text
        })
      }} />
    <nav className="cluster question-controls" aria-label="切换试题">
      {position > 0 && <a className="button" href={url(collection, attempt, packet.questions[position - 1].id)}>上一题</a>}
      {position + 1 < packet.questions.length
        ? <a className="button button-primary" href={url(collection, attempt, packet.questions[position + 1].id)}>下一题</a>
        : <button className="button-primary" type="button" onClick={() => setConfirm(true)}>检查并交卷</button>}
    </nav>
  </div>
}

export default function ExamRoom(props: PageProps) {
  if (!props.segments[0]) return <ExamList {...props} />
  const collection = findTimedCollection(props.index, props.segments[0])
  if (!collection) return <section className="empty-state"><h1>找不到这份试卷</h1><a className="button" href="#/exam">回模考室</a></section>
  return <PaperRoom key={collection.id} {...props} collection={collection} />
}

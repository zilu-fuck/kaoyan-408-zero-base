import { useEffect, useMemo, useState } from 'react'
import { loadPack, usePack } from '../data'
import { SourceHtml } from '../reader'
import { MathVisualSlots } from '../visuals/math/registry'
import { compatibleAttemptPack, mistakeReasons, recordMistake } from '../progress'
import { canEdit, newAttempt, saveMark, submitAttempt } from '../exam/grading'
import { QuestionView } from '../exam/QuestionView'
import { SelfAssessment } from '../exam/SelfAssessment'
import { useTutor, useTutorPageContext } from '../tutor/context'
import { TUTOR_PROMPTS } from '../tutor/types'
import type { TutorPageContext } from '../tutor/types'
import type { Attempt, Collection, PageProps, PromptPack, PromptQuestion, ReviewPack, ReviewQuestion, Progress } from '../types'
import { inScope } from '../types'
import '../exam/workroom.css'

type StagePack = { questions: (Partial<ReviewQuestion> & { id: string; steps?: string[] })[] }
const path = (owner: string, qid?: string) => '#/practice/' + owner + (qid ? '/' + qid : '')

function PracticeHome({ index, progress }: PageProps) {
  return <div className="stack">
    <header className="page-heading"><h1>闯关刷题室</h1><p>选一道题独立做，再按需要看提示和解析。</p></header>
    {(['math', 'english', 'cs'] as const).map((subject) => {
      const levels = index.collections.filter((entry) => entry.subject === subject && !entry.code)
      const visible = levels.filter((entry) => inScope(entry.scope, progress.settings))
      const extra = levels.filter((entry) => !visible.includes(entry))
      const tile = (entry: Collection) => <article key={entry.id} className="card paper-card">
        <p className="muted">{entry.questions.filter((q) => inScope(q.scope, progress.settings)).length || entry.questions.length} 题</p>
        <h3>{entry.title}</h3><a className="button" href={path(entry.id)}>打开练习</a>
      </article>
      if (!levels.length) return null
      return <section key={subject} id={'practice-' + subject} className="stack"><h2>{{ math: '数学', english: '英语', cs: '408' }[subject]}</h2>
        <div className="paper-grid">{visible.map(tile)}</div>
        {!!extra.length && <details className="card"><summary>其他卷种的关卡</summary><div className="paper-grid">{extra.map(tile)}</div></details>}
      </section>
    })}
  </div>
}

function returnHref(owner: string) {
  const target = new URLSearchParams(location.hash.split('?')[1]).get('return')
  return target && /^#\/(?:lectures|mistakes)(?:[/?.]|$)/.test(target) ? target : path(owner)
}

function runs(progress: Progress, owner: string, qid: string) {
  return Object.values(progress.attempts).filter((attempt) => attempt.owner === owner && attempt.deadlineAt === null && attempt.questionIds.includes(qid))
    .sort((a, b) => b.startedAt - a.startedAt)
}

function PracticeQuestion(props: PageProps & { collection: Collection; pack: PromptPack; question: PromptQuestion; visible: PromptQuestion[] }) {
  const { progress, update, collection, pack, question, index, visible } = props
  const { openTutor } = useTutor()
  const qid = question.id
  const history = runs(progress, collection.id, qid).filter((attempt) => compatibleAttemptPack(index, collection, attempt))
  const attempt = history[0]
  const [stage, setStage] = useState(Math.max(0, ...(attempt?.hints[qid] ?? [])))
  const [step, setStep] = useState(1)
  const [editKey, setEditKey] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [savedTag, setSavedTag] = useState(false)
  const hasPhasePacks = !collection.code
  const hints = usePack<StagePack>(stage >= 1 && hasPhasePacks ? 'hint/' + collection.id : undefined)
  const steps = usePack<StagePack>(stage >= 2 && hasPhasePacks ? 'step/' + collection.id : undefined)
  // Practice can reuse a served exam for closed-book revision. This fetch is
  // confined to explicit reveal/check actions in PracticeRoom.
  const reviews = usePack<ReviewPack>(stage >= (hasPhasePacks ? 3 : 1) || attempt?.status === 'submitted' ? 'review/' + collection.id : undefined)
  const full = reviews.data?.questions.find((entry) => entry.id === qid)
  const hintEntry = hints.data?.questions.find((entry) => entry.id === qid)
  const hint = hintEntry?.hint ?? full?.hint
  const staged = steps.data?.questions.find((entry) => entry.id === qid) ?? full
  const stepsList = staged?.steps
  const passage = pack.passages.find(({ id }) => id === question.passage)
  const translation = stage >= 4 ? reviews.data?.passages.find(({ id }) => id === question.passage) : undefined
  const position = visible.findIndex((entry) => entry.id === qid)
  const mark = attempt?.scores[qid]
  const isEnglish = collection.subject === 'english'
  const isCs = collection.subject === 'cs'
  const labels = isEnglish ? ['原文定位', '选择理由／拆解', '揭晓答案', '逐项排错与精翻']
    : isCs ? ['提示卡', '逐步拆解', '揭晓答案', '避坑与完整解析']
      : ['提示卡', '逐步演算', '揭晓答案', '避坑与图解']
  const selectedLocation = stage >= 2 ? staged?.location : stage === 1 ? hintEntry?.location : undefined
  const questionLink = collection.questions.find(({ id }) => id === qid)
  const userAnswer = attempt?.answers[qid]
  const tutorPage = useMemo<TutorPageContext>(() => ({
    activeQuestion: {
      id: qid, owner: collection.id, label: question.label, subject: collection.subject,
      knowledge: question.knowledge ?? questionLink?.knowledge, domain: question.domain ?? questionLink?.domain, prompt: question.prompt,
      options: question.options?.length ? question.options : passage?.options, userAnswer,
      passage: selectedLocation?.html || passage?.html, remediate: questionLink?.remediate,
      answer: full?.answer, steps: stepsList, work: staged?.work, hint,
      reason: staged?.reason, review: full?.review, pitfall: full?.pitfall, source: full?.source,
    },
  }), [qid, collection.id, collection.subject, question, userAnswer, selectedLocation, passage, questionLink, full, stepsList, staged, hint])
  useTutorPageContext(tutorPage)

  useEffect(() => {
    const frame = requestAnimationFrame(() => document.getElementById('question-' + qid)?.scrollIntoView({ block: 'nearest' }))
    return () => cancelAnimationFrame(frame)
  }, [qid])

  function fresh(now: number) { return newAttempt(collection.id, index.packId, [qid], now) }
  function mutateDraft(change: (current: Attempt) => void) {
    const now = Date.now()
    const initial = fresh(now)
    return update((draft) => {
      const latest = runs(draft, collection.id, qid).find((candidate) => compatibleAttemptPack(index, collection, candidate))
      const current = latest ?? initial
      if (!canEdit(current, now)) return
      change(current)
      draft.attempts[current.id] = current
    })
  }

  function reveal(next: number) {
    setStage(next === stage ? 0 : next)
    if (next > stage) void mutateDraft((current) => {
      const hintsUsed = new Set(current.hints[qid] ?? [])
      for (let i = 1; i <= next; i++) hintsUsed.add(i)
      current.hints[qid] = [...hintsUsed]
    })
  }

  async function check() {
    if (busy) return
    const now = Date.now()
    const initial = fresh(now)
    setBusy(true)
    setError(null)
    try {
      const pack = await loadPack<ReviewPack>('review/' + collection.id)
      const info = pack.questions.find((entry) => entry.id === qid)
      if (!info) throw new Error('缺少本题的核对资料')
      await update((draft) => {
        const latest = runs(draft, collection.id, qid).find((candidate) => compatibleAttemptPack(index, collection, candidate)) ?? initial
        if (!canEdit(latest, now)) return
        const scored = submitAttempt(latest, [info], now)
        draft.attempts[scored.id] = scored
        recordMistake(draft, scored, qid, now, { note: scored.scores[qid]?.status === 'blank' ? '本题未作答' : '' })
      })
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : '暂时无法核对')
    } finally {
      setBusy(false)
    }
  }

  async function retry() {
    const next = fresh(Date.now())
    await update((draft) => { draft.attempts[next.id] = next })
    setStage(0); setStep(1); setEditKey((value) => value + 1); setSavedTag(false); setNote(''); setReason('')
  }

  function assess(values: Record<string, number>, alternate: boolean, equal: boolean, manualCorrect?: boolean) {
    if (!full || !attempt) return
    const now = Date.now()
    void update((draft) => {
      const previous = draft.attempts[attempt.id]
      if (!previous) return
      const scored = saveMark(previous, qid, full, values, now, alternate, equal)
      if (scored === previous) return
      draft.attempts[scored.id] = scored
      const mark = scored.scores[qid]
      const correct = manualCorrect ?? (mark.max2 === null
        ? full.grade.criteria.length > 0 && full.grade.criteria.every(criterion => mark.criteria?.[criterion.id] === criterion.max2)
        : mark.score2 === mark.max2)
      recordMistake(draft, scored, qid, now, { correct })
    })
  }

  const phaseError = hints.error || steps.error || reviews.error
  const loadingPhase = !phaseError && (stage === 1 && hasPhasePacks && !hints.data || stage >= 2 && hasPhasePacks && !steps.data || stage >= 3 && !reviews.data)
  const saved = attempt && attempt.status !== 'in-progress'
  return <div className="stack">
    <header className="page-heading practice-question-heading">
      <a href={returnHref(collection.id)}>返回{location.hash.includes('return=') ? '原学习位置' : '练习列表'}</a>
      <h1>{collection.title}</h1>
    </header>
    <QuestionView key={qid + '/' + editKey} question={question} passage={passage} location={selectedLocation} translation={translation}
      answer={attempt?.answers[qid]} onQuestion={(id) => { location.hash = path(collection.id, id) }}
      onAnswer={saved ? undefined : (text) => { void mutateDraft((current) => { current.answers[qid] = text }) }} showSavedAnswer={Boolean(saved)} />

    <div className="cluster practice-actions">
      {!saved && <button className="button-primary" type="button" disabled={busy} onClick={() => void check()}>{busy ? '正在核对…' : '核对并保存作答'}</button>}
      {saved && <button className="button-primary" type="button" onClick={() => void retry()}>重新独立做题</button>}
      {mark && <output className="chip" role="status">{mark.status === 'correct' ? '作答正确' : mark.status === 'incorrect' ? '这题需要再练' : mark.status === 'blank' ? '已记录空答' : mark.status === 'scored' ? '已保存自评' : '待自评'}</output>}
      {isCs && mark?.status === 'scored' && mark.max2 !== null && <span className="chip">{(mark.score2 ?? 0) / 2} / {mark.max2 / 2} 分</span>}
      {!!history.length && <span className="muted">第 {history.length} 次尝试</span>}
    </div>
    {error && <p role="alert">{error}</p>}

    <section className="card practice-reveal">
      <h2>分步讲解</h2>
      <div className="cluster" role="group" aria-label="揭示讲解">
        {labels.map((label, index) => <button key={label} type="button" aria-pressed={stage === index + 1} onClick={() => reveal(index + 1)}>{label}</button>)}
      </div>
      {loadingPhase && <p role="status">正在读取本步讲解…</p>}
      {phaseError && <div role="alert"><p>{phaseError}</p><button type="button" onClick={() => { hints.retry(); steps.retry(); reviews.retry() }}>重读讲解</button></div>}
      {stage === 1 && (hint ? <SourceHtml html={hint} />
        : isEnglish ? <p>先回原文。圈出题干里的关键词，找表达相同意思的那句。</p>
          : isCs ? <p>先画出题目给的初始状态，再写下一次操作改了什么。</p>
            : <p>先写下已知条件和要找的量，再列出可能用到的公式。</p>)}
      {stage === 2 && <div className="practice-steps">
        {staged?.location?.html && <SourceHtml html={staged.location.html} />}
        {stepsList?.length
          ? <><ol>{stepsList.slice(0, step).map((item, index) => <li key={index}><SourceHtml html={item} /></li>)}</ol>
            {step < stepsList.length && <button type="button" onClick={() => setStep(step + 1)}>再看一步</button>}</>
          : <SourceHtml html={staged?.work || staged?.reason} />}
        {!loadingPhase && !(staged?.work || staged?.reason || stepsList?.length) && <p>把思路写完整，再用参考作答逐项核对。</p>}
      </div>}
      {stage >= 3 && full && <>
        <h3>参考答案</h3><SourceHtml html={full.answer} />
        <MathVisualSlots questionId={qid} phase="review" />
      </>}
      {stage >= 4 && full && <>
        {full.pitfall && <><h3>容易在哪里出错</h3><SourceHtml html={full.pitfall} /></>}
        {full.review && <details open><summary>完整解析</summary><SourceHtml html={full.review} /></details>}
        {full.source && <a href={'#/lectures/source/' + full.source.doc + '?line=' + full.source.line}>查看原文位置</a>}
      </>}
      {(stage >= 2 || isCs) && !loadingPhase && !phaseError && <div className="tutor-inline-actions">
        <button type="button" className="tutor-page-button" onClick={() => openTutor(TUTOR_PROMPTS.steps)}>
          这题卡壳？问老师拆解
        </button>
      </div>}
    </section>

    {full && mark && (mark.status === 'rubric' || mark.status === 'review') && <div className="stack">
      {stage < 3 && <section className="card"><h3>先揭晓答案，再做自评</h3><button type="button" onClick={() => reveal(3)}>打开参考作答</button></section>}
      {stage >= 3 && (full.grade.method === 'checklist' && !full.grade.criteria.length
        ? <section className="card"><h3>这题做得怎样</h3><div className="cluster">
          <button type="button" onClick={() => assess({}, false, false, false)}>需要再练</button>
          <button type="button" className="button-primary" onClick={() => assess({}, false, false, true)}>独立做对</button>
        </div></section>
        : <SelfAssessment key={attempt?.id} grade={full.grade} mark={mark} answer={attempt?.answers[qid] ?? ''} onScore={assess} />)}
    </div>}
    {saved && attempt && <section className="card mistake-note">
      <h3>记下第一处卡点</h3>
      <div className="cluster"><label>错因 <select value={reason} onChange={(event) => { setReason(event.target.value); setSavedTag(false) }}>
        <option value="">选择</option>{mistakeReasons.map((name) => <option key={name}>{name}</option>)}</select></label>
      <button type="button" onClick={() => {
        const now = Date.now()
        void update((draft) => {
          const latest = draft.attempts[attempt.id]
          if (latest) recordMistake(draft, latest, qid, now, { reasons: reason ? [reason] : [], note, force: true })
        }).then(() => setSavedTag(true))
      }} disabled={!reason && !note.trim()}>记到错题本</button>
      {savedTag && <span role="status">已记录</span>}</div>
      <textarea aria-label="第一处卡点" rows={2} maxLength={1000} value={note} onChange={(event) => { setNote(event.target.value); setSavedTag(false) }} />
    </section>}
    <nav className="cluster" aria-label="切换练习">
      {position > 0 && <a className="button" href={path(collection.id, visible[position - 1].id)}>上一题</a>}
      {position >= 0 && visible[position + 1] && <a className="button button-primary" href={path(collection.id, visible[position + 1].id)}>下一题</a>}
      <a className="button" href="#/mistakes">错题本</a>
    </nav>
    <section className="card">
      <h2>回讲义补课</h2><div className="cluster">{(questionLink?.remediate ?? []).map((id) =>
        <a key={id} className="button" href={'#/lectures/' + id}>{index.lessons.find((item) => item.id === id)?.title ?? id}</a>)}</div>
    </section>
    {history.length > 1 && <details className="card"><summary>重做历史 · {history.length} 次</summary>
      <ul>{history.map((attempt) => <li key={attempt.id}>{new Date(attempt.startedAt).toLocaleString('zh-CN')} · {attempt.status === 'complete' ? '已完成' : attempt.status === 'submitted' ? '待自评' : '草稿'} · {attempt.hints[qid]?.length ? '用过提示' : '独立作答'}</li>)}</ul>
    </details>}
  </div>
}

function LevelRoom(props: PageProps & { collection: Collection }) {
  const { collection, progress, segments } = props
  const [expanded, setExpanded] = useState(false)
  const [listMode, setListMode] = useState(false)
  const { data, error, retry } = usePack<PromptPack>('prompt/' + collection.id)
  if (!data) return <section className="card"><h1>{collection.title}</h1>
    {error ? <><p role="alert">{error}</p><button type="button" onClick={retry}>重读题目</button></> : <p role="status">正在打开题目…</p>}
  </section>
  const matching = data.questions.filter((entry) => inScope(entry.scope, progress.settings))
  const visible = expanded || collection.code || !matching.length ? data.questions : matching
  const selected = data.questions.find(({ id }) => id === segments[1])
  if (selected) return <PracticeQuestion key={selected.id} {...props} pack={data} question={selected} visible={visible} />
  return <div className="stack">
    <header className="page-heading"><a href="#/practice">返回所有关卡</a><h1>{collection.title}</h1></header>
    <div className="cluster">
      {visible[0] && <a className="button button-primary" href={path(collection.id, visible[0].id)}>从第一题开始</a>}
      <button type="button" aria-pressed={listMode} onClick={() => setListMode(!listMode)}>{listMode ? '收起题目列表' : '展开题目列表'}</button>
      {matching.length !== data.questions.length && !collection.code && <button type="button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{expanded ? '收起其他卷种' : '展开其他卷种'}</button>}
    </div>
    {listMode ? <div className="stack">{visible.map((question) => <div key={question.id} className="stack">
      <QuestionView question={question} passageHidden />
      <a href={path(collection.id, question.id)}>打开{question.label}作答</a>
    </div>)}</div>
      : <div className="card answer-grid">{visible.map((entry) => <a key={entry.id} className="button" href={path(collection.id, entry.id)}>{entry.label}</a>)}</div>}
  </div>
}

export default function PracticeRoom(props: PageProps) {
  if (!props.segments[0]) return <PracticeHome {...props} />
  const collection = props.index.collections.find((entry) => entry.id === props.segments[0])
  if (!collection) return <section className="empty-state"><h1>找不到这个练习</h1><a className="button" href="#/practice">回闯关刷题室</a></section>
  return <LevelRoom key={collection.id} {...props} collection={collection} />
}

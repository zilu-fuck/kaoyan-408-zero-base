import { useState } from 'react'
import type { Grade, Mark } from '../types'
import { SourceHtml } from '../reader'
import { scoreRubric, writingWordCount } from './grading'

interface Props {
  grade: Grade
  mark: Mark
  answer: string
  onScore: (values: Record<string, number>, alternateActivity: boolean, confirmedFill: boolean) => void
}

export function SelfAssessment({ grade, mark, answer, onScore }: Props) {
  const [values, setValues] = useState<Record<string, number>>({})
  const [alternateActivity, setAlternate] = useState(false)
  if (mark.status === 'review') return <section className="card self-assessment">
    <h3>核对填空</h3>
    <p>系统无法确认这种写法。对照原解，核对两边是否完全等价。</p>
    <div className="cluster">
      <button type="button" onClick={() => onScore({}, false, false)}>不等价 · 0 分</button>
      <button className="button-primary" type="button" onClick={() => onScore({}, false, true)}>等价 · {grade.max2! / 2} 分</button>
    </div>
  </section>
  if (mark.status !== 'rubric') return null

  const draft = scoreRubric(grade, answer, values, alternateActivity)
  const completedCriteria = grade.criteria.filter(criterion => draft.criteria?.[criterion.id] === criterion.max2).length
  const mini = grade.policy === 'mini-writing'
  if (!grade.criteria.length) return <section className="card self-assessment">
    <h3>对照参考作答</h3>
    <p>这道练习用参考答案校对。看完后可以记录是否独立做对。</p>
    <button className="button-primary" type="button" onClick={() => onScore({}, false, false)}>完成核对</button>
  </section>
  return <section className="card self-assessment">
    <h3>逐项自评</h3>
    {mini && <>
      <label className="check-line"><input type="checkbox" checked={alternateActivity} onChange={(event) => setAlternate(event.target.checked)} /> 我把邀请改成了其他活动（最高 9 分）</label>
      <p className="muted">正文 {writingWordCount(answer)} 词。长度按原卷给分。</p>
    </>}
    {grade.criteria.map((criterion, index) => {
      const groupChanged = criterion.group !== grade.criteria[index - 1]?.group
      const appliedValue = draft.criteria?.[criterion.id] ?? 0
      const autoLength = mini && criterion.group === '正文长度'
      const excluded = mini && alternateActivity && (index < 7 || index === 11)
      const checkbox = criterion.allowed2.length === 2
      const controlId = 'criterion-' + criterion.id
      return <div key={criterion.id}>
        {groupChanged && criterion.group && <h4>{criterion.group}</h4>}
        <div className="criterion-row">
          <label htmlFor={controlId}><SourceHtml html={criterion.html} /></label>
          {autoLength ? <output id={controlId}>{appliedValue / 2} / {criterion.max2 / 2} 分</output>
            : checkbox ? <label className="check-line">
              <input id={controlId} type="checkbox" checked={appliedValue === criterion.max2} disabled={excluded}
                onChange={(event) => setValues({ ...values, [criterion.id]: event.target.checked ? criterion.max2 : 0 })} />
              <span>{criterion.max2 === 1 && grade.max2 === null ? '完成' : criterion.max2 / 2 + ' 分'}</span>
            </label>
              : <select id={controlId} value={appliedValue} disabled={excluded}
                onChange={(event) => setValues({ ...values, [criterion.id]: Number(event.target.value) })}>
                {criterion.allowed2.map((value) => <option key={value} value={value}>{value / 2} / {criterion.max2 / 2} 分</option>)}
              </select>}
        </div>
        {criterion.sourceHtml && <details className="criterion-source"><summary>原文采分依据{criterion.line ? ' · 第 ' + criterion.line + ' 行' : ''}</summary><SourceHtml html={criterion.sourceHtml} /></details>}
      </div>
    })}
    <div className="cluster self-assessment-footer">
      <output aria-live="polite">{grade.max2 === null ? '完成 ' + completedCriteria + ' / ' + grade.criteria.length + ' 项' : (draft.score2 ?? 0) / 2 + ' / ' + grade.max2 / 2 + ' 分'}</output>
      <button type="button" className="button-primary" onClick={() => onScore(values, alternateActivity, false)}>保存本题自评</button>
    </div>
  </section>
}

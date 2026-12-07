import { useRef, useState, type FormEvent } from 'react';
import { useTutor } from './context';
import { learnerStatusLabels, learnerSubjectLabels, learnerSubjects, memoryLimits, nextLearnerMemoryStatus } from './memory';
import type { LearnerMemoryNote, LearnerMemorySubject } from './memory';

function emptyDraft(subject: LearnerMemorySubject = 'general') {
  return { topic: '', subject, note: '' };
}

export function TutorMemoryPanel({ onPractice }: { onPractice: (note: LearnerMemoryNote) => void }) {
  const { context, memory, closeTutor, saveMemory, removeMemory, changeMemoryStatus, syncMemory, busy, storageError } = useTutor();
  const activeSubject = context.activeQuestion?.subject ?? (context.activeLesson?.id.startsWith('en.') ? 'english' :
    context.activeLesson ? 'math' : 'general');
  const [editing, setEditing] = useState<string>();
  const [draft, setDraft] = useState(() => emptyDraft(activeSubject));
  const [message, setMessage] = useState('');
  const topicInput = useRef<HTMLInputElement>(null);
  const mastered = memory.filter(note => note.status === 'mastered').length;
  const reasons = context.weakSummary.topReasons.filter(entry => entry.reason !== '未标错因').slice(0, 3);

  function reset() {
    setEditing(undefined);
    setDraft(emptyDraft(activeSubject));
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.topic.trim()) return;
    const current = memory.find(note => note.id === editing);
    saveMemory({ ...current, ...draft, status: current?.status ?? 'struggling' });
    setMessage(current ? '已更新这条记忆。' : '已记进记忆本。');
    reset();
  }

  function edit(note: LearnerMemoryNote) {
    setEditing(note.id);
    setDraft({ topic: note.topic, subject: note.subject, note: note.note });
    topicInput.current?.focus();
  }

  return <section className="tutor-memory" id="tutor-memory" aria-label="记忆本">
    <section className="tutor-memory-profile" aria-label="学习画像">
      <h3>学习画像</h3>
      <p className="tutor-memory-track">{context.track.math === '301' ? '数一 301' : '数二 302'} · {context.track.english === '201' ? '英一 201' : '英二 204'}</p>
      <dl>
        <div><dt>薄弱点</dt><dd>{memory.length - mastered}</dd></div>
        <div><dt>已攻克</dt><dd>{mastered}</dd></div>
      </dl>
      {reasons.length > 0 && <div className="tutor-memory-reasons">
        <span>常见错因</span>
        <ul>{reasons.map(({ reason, count }) => <li key={reason}>{reason} {count}</li>)}</ul>
      </div>}
      <button type="button" onClick={() => {
        syncMemory();
        setMessage(context.weakSummary.mistakeCount ? '已检查错题本里的薄弱点。' : '错题本里还没有记录。');
      }}>从错题本同步薄弱点</button>
    </section>

    <form className="tutor-memory-form" onSubmit={submit}>
      <h3>{editing ? '编辑记忆' : '我觉得哪里吃力'}</h3>
      <div className="tutor-memory-fields">
        <label className="form-field">主题
          <input ref={topicInput} required maxLength={memoryLimits.topic} value={draft.topic} placeholder="例如 二倍角"
            onChange={event => setDraft({ ...draft, topic: event.target.value })} />
        </label>
        <label className="form-field">学科
          <select value={draft.subject} onChange={event => setDraft({ ...draft, subject: event.target.value as LearnerMemorySubject })}>
            {learnerSubjects.map(subject => <option key={subject} value={subject}>{learnerSubjectLabels[subject]}</option>)}
          </select>
        </label>
      </div>
      <label className="form-field">一句话备注
        <textarea rows={2} maxLength={memoryLimits.note} value={draft.note} placeholder="例如 分不清该用哪条余弦公式"
          onChange={event => setDraft({ ...draft, note: event.target.value })} />
      </label>
      <div className="tutor-memory-actions">
        <button type="submit" className="button-primary" disabled={!draft.topic.trim()}>{editing ? '保存修改' : '添加到记忆本'}</button>
        {editing && <button type="button" onClick={reset}>取消编辑</button>}
      </div>
    </form>

    {message && <p className="tutor-action-feedback" role="status">{message}</p>}
    {storageError && <p className="tutor-feedback" role="alert">浏览器暂时无法保存老师记忆。</p>}
    <ul className="tutor-memory-notes" aria-label="记忆条目">
      {memory.map(note => <li key={note.id}>
        <article aria-label={note.topic}>
          <header>
            <div><h4>{note.topic}</h4><small>{learnerSubjectLabels[note.subject]}</small></div>
            <button className="tutor-memory-status" data-status={note.status} type="button"
              title={`切换为${learnerStatusLabels[nextLearnerMemoryStatus(note.status)]}`}
              onClick={() => changeMemoryStatus(note, nextLearnerMemoryStatus(note.status))}>{learnerStatusLabels[note.status]}</button>
          </header>
          {note.note && <p>{note.note}</p>}
          <div className="tutor-memory-actions">
            {note.href && <a href={note.href} onClick={closeTutor}>查看教材</a>}
            <button type="button" disabled={busy} onClick={() => onPractice(note)}>让老师按记忆出题</button>
            <button type="button" onClick={() => edit(note)}>编辑</button>
            <button type="button" onClick={() => {
              removeMemory(note.id);
              if (editing === note.id) reset();
              setMessage('已删除这条记忆。');
            }}>删除</button>
          </div>
        </article>
      </li>)}
    </ul>
  </section>;
}

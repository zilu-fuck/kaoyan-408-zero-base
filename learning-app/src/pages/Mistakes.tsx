import { useRef, useState } from 'react';
import { localDay } from '../progress/calendar';
import { MAX_IMPORT_BYTES, readBackup } from '../progress';
import { useTutor } from '../tutor/context';
import { exportLearnerMemory, memoryLimits } from '../tutor/memory';
import { TUTOR_PROMPTS } from '../tutor/types';
import type { Collection, Mistake, PageProps, Progress, Scope } from '../types';

const scopeNames: Partial<Record<Scope, string>> = { '301': '数一', '302': '数二', '201': '英一', '204': '英二' };

function download(content: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function matchesTrack(scope: Scope | undefined, subject: Collection['subject'] | undefined, filter: string) {
  if (!filter) return true;
  if (scope === filter) return true;
  if (filter === '301' || filter === '302') return subject === 'math' && (scope === 'math' || scope === 'all');
  return subject === 'english' && (scope === 'english' || scope === 'all');
}

function prettyDate(value: number, timeZone: string) {
  return new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeZone }).format(value);
}

function MistakeCard({ qid, data, page }: { qid: string; data: Mistake; page: PageProps }) {
  const { index, progress } = page;
  const { openTutor } = useTutor();
  const owner = index.collections.find(item => item.questions.some(question => question.id === qid));
  const question = owner?.questions.find(item => item.id === qid);
  const lesson = index.lessons.find(item => item.id === question?.remediate[0]);
  const latest = data.history.findLast(entry => entry.independent);
  const attempts = data.attempts.map(id => progress.attempts[id]);
  const answerSheet = attempts.findLast(attempt => attempt?.deadlineAt !== null && attempt?.submittedAt);
  const lastSubmission = attempts.findLast(attempt => attempt && attempt.status !== 'in-progress');
  const due = data.due <= localDay(Date.now(), progress.settings.timeZone);

  function askAboutMistake() {
    openTutor(TUTOR_PROMPTS.steps, {
      examAttemptId: owner?.code ? lastSubmission?.id : undefined,
      activeQuestion: {
        id: qid, owner: owner?.id ?? lastSubmission?.owner ?? '', label: question?.label ?? qid,
        subject: owner?.subject, domain: question?.domain, knowledge: question?.knowledge, remediate: question?.remediate,
        userAnswer: lastSubmission?.answers[qid], loss: data.firstError || data.reasons.join('、'),
      },
    });
  }

  return <article className="card mistake-card">
    <div className="section-bar">
      <div><p className="muted">{owner?.title ?? '旧教材中的题目'}</p><h2>{question?.label ?? qid}</h2></div>
      <span className={`chip${due ? ' warning' : ''}`}>{due ? '已到期' : '下次'} · {data.due}</span>
    </div>
    {data.reasons.length > 0 && <div className="cluster mistake-reasons">{data.reasons.map(reason => <span className="chip warning" key={reason}>{reason}</span>)}</div>}
    <dl className="mistake-detail">
      <div><dt>第一次卡在</dt><dd>{data.firstError || '还没写下具体步骤'}</dd></div>
      <div><dt>最近独立重做</dt><dd>{latest ? `${prettyDate(latest.at, progress.settings.timeZone)} · ${latest.correct ? '做对了' : '还需复练'}` : '还没有独立重做'}</dd></div>
    </dl>
    <div className="cluster">
      {owner && <a className="button button-primary" href={`#/practice/${owner.id}/${qid}?return=${encodeURIComponent('#/mistakes')}`}>从头重做</a>}
      {lesson && <a className="button" href={`#/lectures/${lesson.doc}/${lesson.id}`}>补课 · {lesson.title}</a>}
      {owner?.code && answerSheet && <a className="text-link" href={`#/exam/${owner.code}/${answerSheet.id}/${qid}`}>查看交卷记录</a>}
      <button type="button" className="tutor-page-button" onClick={askAboutMistake}>问老师这题</button>
    </div>
    {data.history.length > 0 && <details className="mistake-history">
      <summary>复做记录（{data.history.length} 次）</summary>
      <ol>{data.history.slice().reverse().map((run, i) => <li key={`${run.at}-${i}`}>
        {prettyDate(run.at, progress.settings.timeZone)} · {run.independent ? '独立重做' : '看过提示'} · {run.correct ? '做对了' : '仍有失分'}
      </li>)}</ol>
    </details>}
  </article>;
}

function TutorMemoryBackup({ day }: { day: string }) {
  const { memory, restoreMemory } = useTutor();
  const [feedback, setFeedback] = useState({ text: '', error: false });
  const [reading, setReading] = useState(false);

  async function restore(file: File) {
    setReading(true);
    try {
      if (file.size > memoryLimits.backupBytes) throw new Error('老师记忆备份超过 128 KB。');
      const count = restoreMemory(await file.text());
      setFeedback({ text: count ? `已将备份中的 ${count} 条记忆合并到记忆本。` : '这份备份里没有记忆条目。', error: false });
    } catch (error) {
      setFeedback({ text: error instanceof Error ? error.message : '老师记忆导入失败。', error: true });
    } finally {
      setReading(false);
    }
  }

  return <section className="card stack">
    <div><h2>老师记忆</h2><p>记忆本用单独的备份文件。导入时合并条目，同一条保留最近更新的版本。</p></div>
    <div className="cluster"><button type="button" onClick={() => download(exportLearnerMemory(memory), `考研自习室-老师记忆-${day}.json`)}>导出老师记忆</button></div>
    <label className="form-field">导入老师记忆
      <input type="file" accept=".json,application/json" disabled={reading} onChange={event => {
        const file = event.currentTarget.files?.[0];
        if (file) void restore(file);
        event.currentTarget.value = '';
      }} />
    </label>
    {feedback.text && <p className={feedback.error ? 'status-message' : 'muted'} role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </section>;
}

function SaveData({ page }: { page: PageProps }) {
  const [candidate, setCandidate] = useState<Progress>();
  const [message, setMessage] = useState('');
  const [isError, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const { progress, prepareImport, restore, storageError } = page;
  const day = localDay(Date.now(), progress.settings.timeZone);
  const backup = readBackup();

  async function open(file: File) {
    const reading = ++request.current;
    setCandidate(undefined);
    setMessage('正在检查存档…');
    setError(false);
    try {
      if (file.size > MAX_IMPORT_BYTES) throw new Error('存档超过 8 MiB。');
      const text = await file.text();
      if (reading !== request.current) return;
      setCandidate(prepareImport(text));
      setMessage('校验通过，可以恢复。');
    } catch (error) {
      if (reading !== request.current) return;
      setError(true);
      setMessage(error instanceof Error ? error.message : '读取存档失败。');
    }
  }

  async function confirm() {
    if (!candidate || busy) return;
    setBusy(true);
    try {
      if (await restore(candidate)) {
        setCandidate(undefined);
        setError(false);
        setMessage('存档已恢复。恢复前的存档可下载。');
      } else {
        setMessage('恢复失败，之前保存的进度仍然可用。');
        setError(true);
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '恢复失败。');
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="save-grid">
    <section className="card stack">
      <div><h2>导出进度</h2><p>备份里有答卷、课程进度、错题和词卡，可在另一台电脑上恢复。</p></div>
      {storageError && <p className="status-message" role="alert">{storageError}</p>}
      <div className="cluster">
        <button type="button" className="button-primary" onClick={() => download(JSON.stringify(progress, null, 2), `考研自习室进度-${day}.json`)}>导出当前存档</button>
        {backup && <button type="button" onClick={() => download(backup, `考研自习室-恢复前备份-${day}.json`)}>下载恢复前的备份</button>}
      </div>
    </section>
    <section className="card stack">
      <div><h2>恢复进度</h2><p>先选择导出的 JSON 文件，检查后再确认替换这台电脑上的进度。</p></div>
      <label className="form-field"><span>选择存档文件</span><input type="file" accept=".json,application/json" disabled={busy}
        onChange={event => {
          const input = event.currentTarget;
          const file = input.files?.[0];
          if (file) void open(file);
          input.value = '';
        }} /></label>
      {message && <p className={isError ? 'status-message' : 'muted'} role={isError ? 'alert' : 'status'}>{message}</p>}
      {candidate && <div className="restore-preview">
        <dl><div><dt>答卷</dt><dd>{Object.keys(candidate.attempts).length} 份</dd></div>
          <div><dt>错题</dt><dd>{Object.keys(candidate.mistakes).length} 道</dd></div>
          <div><dt>教材</dt><dd>{candidate.packId === progress.packId ? '当前版本' : '其他版本，旧记录保留'}</dd></div></dl>
        <div className="cluster">
          <button type="button" className="button-primary" disabled={busy} onClick={() => void confirm()}>{busy ? '正在恢复…' : '确认恢复'}</button>
          <button type="button" disabled={busy} onClick={() => { setCandidate(undefined); setMessage(''); }}>取消</button>
        </div>
      </div>}
    </section>
    <TutorMemoryBackup day={day} />
  </div>;
}

export default function Mistakes(page: PageProps) {
  const { segments, index, progress, storageError } = page;
  const { openTutor } = useTutor();
  const isData = segments[0] === 'data';
  const [subject, setSubject] = useState(() => {
    const requested = new URLSearchParams(window.location.hash.split('?')[1]).get('subject');
    return requested === 'math' || requested === 'english' || requested === 'cs' ? requested : '';
  });
  const [track, setTrack] = useState('');
  const [collectionId, setCollection] = useState('');
  const [reason, setReason] = useState('');
  const [due, setDue] = useState(() => new URLSearchParams(window.location.hash.split('?')[1]).get('due') ?? '');
  const today = localDay(Date.now(), progress.settings.timeZone);

  const all = Object.entries(progress.mistakes).map(([id, data]) => {
    const owner = index.collections.find(collection => collection.questions.some(question => question.id === id));
    return { id, data, owner, scope: owner?.questions.find(question => question.id === id)?.scope };
  });
  const reasons = [...new Set(all.flatMap(({ data }) => data.reasons))];
  const owners = [...new Set(all.flatMap(({ owner }) => owner ? [owner] : []))];
  const filtered = all.filter(({ data, owner, scope }) =>
    (!subject || owner?.subject === subject) && matchesTrack(scope, owner?.subject, track) &&
    (!collectionId || owner?.id === collectionId) && (!reason || data.reasons.includes(reason)) &&
    (!due || (due === 'today' ? data.due <= today : data.due > today)),
  ).sort((a, b) => a.data.due.localeCompare(b.data.due) || a.id.localeCompare(b.id));

  return <div className="mistakes-page stack">
    <header className="page-heading section-bar">
      <h1>{isData ? '本地数据' : '错题本'}</h1>
      {!isData && <div className="cluster">
        <a className="button" href={'#/arcade/boss' + (subject ? `?subject=${subject}` : '')}>进入错题 Boss 讨伐战</a>
        <button type="button" className="button-primary" onClick={() => openTutor(TUTOR_PROMPTS.weaknesses)}>让老师梳理我的全部错难点</button>
      </div>}
    </header>
    <nav className="cluster" aria-label="错题与数据">
      <a className="button" aria-current={!isData ? 'page' : undefined} href="#/mistakes">错题复做</a>
      <a className={`button${storageError ? ' button-primary' : ''}`} aria-current={isData ? 'page' : undefined} href="#/mistakes/data">导入与导出</a>
    </nav>
    {isData ? <SaveData page={page} /> : <>
      {all.length > 0 && <div className="card mistake-filters">
        <label className="form-field"><span>学科</span><select value={subject} onChange={event => {
          const selected = event.currentTarget.value;
          setSubject(selected);
          if (selected === 'cs') setTrack('');
          if (collectionId && selected && owners.find(owner => owner.id === collectionId)?.subject !== selected) setCollection('');
        }}>
          <option value="">全部</option><option value="math">数学</option><option value="english">英语</option><option value="cs">408</option>
        </select></label>
        <label className="form-field"><span>卷种</span><select value={track} disabled={subject === 'cs'} onChange={event => setTrack(event.currentTarget.value)}>
          <option value="">全部</option>{Object.entries(scopeNames).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select></label>
        <label className="form-field"><span>关卡或试卷</span><select value={collectionId} onChange={event => setCollection(event.currentTarget.value)}>
          <option value="">全部</option>{owners.filter(owner => !subject || owner.subject === subject).map(owner => <option value={owner.id} key={owner.id}>{owner.title}</option>)}
        </select></label>
        <label className="form-field"><span>错因</span><select value={reason} onChange={event => setReason(event.currentTarget.value)}>
          <option value="">全部</option>{reasons.map(label => <option value={label} key={label}>{label}</option>)}
        </select></label>
        <label className="form-field"><span>复做日期</span><select value={due} onChange={event => setDue(event.currentTarget.value)}>
          <option value="">全部</option><option value="today">已到期</option><option value="later">未到期</option>
        </select></label>
      </div>}
      {filtered.length > 0 ? <div className="stack">{filtered.map(({ id, data }) => <MistakeCard key={id} qid={id} data={data} page={page} />)}</div>
        : <section className="empty-state">
          <h2>{all.length ? '当前筛选没有错题' : '还没有错题'}</h2>
          {all.length ? <button type="button" onClick={() => { setSubject(''); setTrack(''); setCollection(''); setReason(''); setDue(''); }}>清除筛选</button>
            : <a className="text-link" href="#/practice">先做一道练习 →</a>}
        </section>}
    </>}
  </div>;
}

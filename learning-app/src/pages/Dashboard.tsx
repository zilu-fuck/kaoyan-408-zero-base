import { useState } from 'react';
import { totalStars } from '../arcade/progress';
import { useArcade } from '../arcade/session';
import { ARCADE_MAX_STARS } from '../arcade/types';
import '../arcade/arcade.css';
import { localDay } from '../progress/calendar';
import { compatibleAttemptPack } from '../progress';
import { SourceHtml } from '../reader';
import { useTutor } from '../tutor/context';
import { TUTOR_PROMPTS } from '../tutor/types';
import { inScope } from '../types';
import type { EnglishCode, MathCode, Month, PageProps, PaperCode } from '../types';

const combinations = [
  { math: '301', english: '201', label: '学硕 · 数一与英一' },
  { math: '302', english: '204', label: '专硕 · 数二与英二' },
  { math: '301', english: '204', label: '自选 · 数一与英二' },
  { math: '302', english: '201', label: '自选 · 数二与英一' },
] as const;

function currentMonth(start: string, today: string) {
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${today}T00:00:00Z`);
  const difference = (to.getUTCFullYear() - from.getUTCFullYear()) * 12 + to.getUTCMonth() - from.getUTCMonth();
  const month = Number.isFinite(difference) ? difference - Number(to.getUTCDate() < from.getUTCDate()) : 0;
  return Math.max(0, Math.min(11, month));
}

function Arrow() { return <span className="arrow" aria-hidden="true">→</span>; }

function WeeklyHours({ month }: { month: Month & { hours?: string | number[] } }) {
  const hours = Array.isArray(month.hours) ? month.hours : month.hours?.match(/\d+/gu)?.map(Number);
  if (hours?.length !== 4) return null;
  return <dl className="week-hours" aria-label="每周学习时间">
    {['数学', '英语', '408', '政治'].map((label, index) => <div key={label}><dt>{label}</dt><dd>{hours[index]}<small> 小时</small></dd></div>)}
  </dl>;
}

export default function Dashboard({ index, progress, update }: PageProps) {
  const { openTutor } = useTutor();
  const { progress: arcade } = useArcade();
  const { settings } = progress;
  const today = localDay(Date.now(), settings.timeZone);
  const actualMonth = currentMonth(settings.startedOn, today);
  const [monthChoice, setMonthChoice] = useState<number>();
  const monthNumber = monthChoice ?? actualMonth;
  const month = index.months[monthNumber];
  const monthGoal = month && `${month.math}${month.english.split('。', 1)[0]}${month.english ? '。' : ''}`;
  const dueEntries = Object.entries(progress.mistakes).filter(([, item]) => item.due <= today);
  const dueMistakes = dueEntries.length;
  const dueCsMistakes = dueEntries.filter(([id]) => id.startsWith('cs.')).length;
  const dueCards = Object.values(progress.reviews).filter(item => item.due <= today).length;
  const lessons = index.lessons.filter(lesson => inScope(lesson.scope, settings) && !progress.lessons[lesson.id]?.readAt);
  const nextLesson = lessons.slice().sort((a, b) => (progress.lessons[b.id]?.visitedAt ?? 0) - (progress.lessons[a.id]?.visitedAt ?? 0))[0];
  const nextCsLesson = lessons.find(lesson => lesson.scope === 'cs');
  const matchingPractice = index.collections.filter(collection => !collection.code && inScope(collection.scope, settings)).flatMap(collection =>
    collection.questions.filter(item => inScope(item.scope, settings) && nextLesson && item.remediate.includes(nextLesson.id))
      .map(item => ({ item, collection })),
  )[0];

  function examStatus(code: PaperCode, idle: string) {
    const collection = index.collections.find(item => item.code === code);
    const attempt = collection && Object.values(progress.attempts)
      .filter(item => item.owner === collection.id && item.deadlineAt !== null && compatibleAttemptPack(index, collection, item))
      .sort((a, b) => b.startedAt - a.startedAt)[0];
    const base = `#/exam/${code}`;
    if (!attempt) return { href: base, label: idle };
    const label = { 'in-progress': '继续作答', submitted: '继续自评', complete: '查看诊断' }[attempt.status];
    return { href: `${base}/${attempt.id}`, label };
  }

  const math = examStatus('math-diag', '开始数学摸底');
  const english = examStatus('en-diag', '英语摸底');
  const cs = examStatus('cs-diag', '408 摸底');
  const hasCs = index.collections.some(collection => collection.subject === 'cs');
  const todayTasks = [
    dueMistakes || dueCards ? { href: dueMistakes ? '#/mistakes?due=today' : '#/workshop/vocab', title: dueMistakes ? '复做到期错题' : '复习到期词卡', note: dueMistakes ? `${dueMistakes} 道待复做` : `${dueCards} 张到期` } : undefined,
    nextLesson ? { href: `#/lectures/${nextLesson.doc}/${nextLesson.id}`, title: nextLesson.title, note: '读一节讲义' } : undefined,
    nextCsLesson && nextCsLesson.id !== nextLesson?.id ? { href: `#/lectures/${nextCsLesson.doc}/${nextCsLesson.id}`, title: nextCsLesson.title, note: '读 408 讲义' } : undefined,
    matchingPractice ? { href: `#/practice/${matchingPractice.collection.id}/${matchingPractice.item.id}`, title: matchingPractice.item.label, note: `${matchingPractice.collection.title} · 做一道同类题` } : undefined,
  ].filter(item => item !== undefined);

  return <div className="dashboard stack">
    <div className="dashboard-heading">
      <div className="page-heading">
        <h1>学习驾驶舱</h1>
        <p>进度会存在这台电脑。</p>
      </div>
      <label className="form-field dashboard-track">
        <span>备考卷种</span>
        <select value={`${settings.math}+${settings.english}`} onChange={event => {
          const [mathCode, englishCode] = event.currentTarget.value.split('+') as [MathCode, EnglishCode];
          void update(draft => {
            draft.settings.math = mathCode;
            draft.settings.english = englishCode;
          });
        }}>
          {combinations.map(item => <option key={item.label} value={`${item.math}+${item.english}`}>
            {item.label}（{item.math}＋{item.english}）
          </option>)}
        </select>
        <small>以报考专业目录里的科目代码为准。</small>
      </label>
    </div>

    <div className="dashboard-top">
      <section className="card start-panel" aria-labelledby="start-title">
        <div className="start-copy">
          <h2 id="start-title">先做一份摸底卷</h2>
          <p>留出 45 分钟，看看该从哪里开始补课。</p>
          <div className="cluster start-actions">
            <a className="button start-primary" href={math.href}>{math.label} <Arrow /></a>
            <a className="button start-secondary" href={english.href}>{english.label === '英语摸底' ? english.label : `英语${english.label}`}</a>
            {hasCs && <a className="button start-secondary" href={cs.href}>{cs.label === '408 摸底' ? cs.label : `408 ${cs.label}`}</a>}
          </div>
        </div>
      </section>

      <section className="card today-panel">
        <h2>今天学什么</h2>
        {todayTasks.length > 0 ? <ul className="today-list">
          {todayTasks.map(task => <li key={task.href}><a href={task.href}>
            <span><small>{task.note}</small><strong>{task.title}</strong></span><Arrow />
          </a></li>)}
        </ul> : <p>今天没有到期项。可以做一套限时练习。</p>}
        <button type="button" className="tutor-page-button dashboard-tutor" onClick={() => openTutor(TUTOR_PROMPTS.weaknesses)}>
          让老师梳理错难点
        </button>
        <div className="cluster today-side-links">
          <a className="text-link" href={`#/exam/${settings.math}`}>数学 {settings.math}</a>
          <a className="text-link" href={`#/exam/${settings.english}`}>英语 {settings.english}</a>
          {hasCs && <>
            <a className="text-link" href="#/lectures/cs.pre">408 讲义</a>
            <a className="text-link" href="#/exam/408-1">408 模拟卷一</a>
            <a className="text-link" href="#/exam/408-2">408 模拟卷二</a>
            {dueCsMistakes > 0 && <a className="text-link" href="#/mistakes?due=today&subject=cs">408 到期错题 {dueCsMistakes} 道</a>}
          </>}
          <a className="text-link" href="#/mistakes?due=today">错题到期 {dueMistakes} 道</a>
        </div>
      </section>
    </div>

    <a className="card dashboard-arcade" href="#/arcade">
      <span><strong>副本闯关</strong><small>约 2 分钟</small></span>
      <span className="dashboard-arcade-score">{totalStars(arcade)} / {ARCADE_MAX_STARS} 星 · Boss 连胜 {arcade.boss.streak}</span>
      <Arrow />
    </a>

    {month && <section className="card month-panel" aria-labelledby="month-title">
      <div className="section-bar"><h2 id="month-title">十二个月备考路线</h2>
        <span className="chip">{monthNumber === actualMonth ? '当前' : '正在查看'}第 {monthNumber + 1} 个月</span></div>
      <div><h3>每周学时</h3><WeeklyHours month={month} /></div>
      <p><strong>本月目标</strong> <SourceHtml html={monthGoal} inline /></p>
      <div className="month-check">
        <h3>月末验收</h3>
        <SourceHtml html={month.check} />
        <label className="check-label">
          <input type="checkbox" checked={progress.months[month.id] ?? false} onChange={event => {
            const checked = event.currentTarget.checked;
            void update(draft => { draft.months[month.id] = checked; });
          }} />我已完成本月验收
        </label>
      </div>
      <details className="month-settings">
        <summary>四科明细与学习起始日</summary>
        <div className="stack month-details">
          <div className="cluster">
            <label className="form-field"><span>查看月份</span>
              <select value={monthNumber} onChange={event => setMonthChoice(Number(event.currentTarget.value))}>
                {index.months.map((row, number) => <option value={number} key={row.id}>第 {number + 1} 个月{progress.months[row.id] ? ' · 已验收' : ''}</option>)}
              </select>
            </label>
            <label className="form-field"><span>从哪天开始备考</span><input type="date" value={settings.startedOn}
              onChange={event => {
                const day = event.currentTarget.value;
                if (!day) return;
                setMonthChoice(undefined);
                void update(draft => { draft.settings.startedOn = day; });
              }} /></label>
          </div>
          <div className="month-subjects">
            <div><h3>{month.english ? '数学' : '数学和英语'}</h3><SourceHtml html={month.math} /></div>
            {month.english && <div><h3>英语</h3><SourceHtml html={month.english} /></div>}
            <div><h3>408</h3><SourceHtml html={month.cs} /></div>
            {month.politics && <div><h3>政治</h3><SourceHtml html={month.politics} /></div>}
          </div>
          <div className="cluster">
            <a className="text-link" href="#/lectures/source/guide.route">查看完整路线 <Arrow /></a>
            <a className="text-link" href="#/lectures/source/guide.books">书单与避坑 <Arrow /></a>
          </div>
        </div>
      </details>
    </section>}
  </div>;
}

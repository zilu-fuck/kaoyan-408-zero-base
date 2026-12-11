import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { tutorInputLimit, useTutor } from './context';
import type { TutorMessage } from './context';
import { QuizCard } from './QuizCard';
import { TutorReplyView } from './render-reply';
import { TutorMemoryPanel } from './TutorMemoryPanel';
import { TUTOR_PROMPTS, tutorContextSubject, type TutorMode } from './types';
import './tutor.css';

const connectionOptions = [
  { id: 'codex', label: '本机 Codex', title: '本机 Codex CLI', detail: '复用已登录的官方 Codex 账号，免填 Key。' },
  { id: 'openai-compatible', label: '自定义 API', title: '自定义 API', detail: '连接支持 OpenAI 格式的模型服务。' },
  { id: 'offline', label: '离线伴学', title: '离线伴学', detail: '断网也能用，依据本地 49 份教材。' },
] as const;
const modeNames = Object.fromEntries(connectionOptions.map(option => [option.id, option.label])) as Record<TutorMode, string>;

function TutorIcon() {
  return <svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6 5.5h16A2.5 2.5 0 0 1 24.5 8v10a2.5 2.5 0 0 1-2.5 2.5H12l-5.5 4v-4H6A2.5 2.5 0 0 1 3.5 18V8A2.5 2.5 0 0 1 6 5.5Z" />
    <path d="M14 16.8c-1.4-1.2-3-1.4-5-1v-5c2-.4 3.6-.2 5 1 1.4-1.2 3-1.4 5-1v5c-2-.4-3.6-.2-5 1Zm0-5v5" />
  </svg>;
}

function ConnectionSettings() {
  const { mode, settings, changeSettings, status, checkingStatus, detectStatus, feedback, storageError, shareStudyContext, changeStudySharing } = useTutor();
  return <section className="tutor-settings" id="tutor-settings" aria-label="连接设置">
    <fieldset className="tutor-connections">
      <legend>选择老师的连接方式</legend>
      {connectionOptions.map(option => <label key={option.id} className="tutor-connection">
        <input type="radio" name="tutor-mode" value={option.id} checked={mode === option.id}
          onChange={() => changeSettings({ mode: option.id })} />
        <span><strong>{option.title}</strong><small>{option.detail}</small></span>
      </label>)}
    </fieldset>

    {mode === 'codex' && <div className="tutor-connection-fields">
      <div className="tutor-cli-status">
        <span role="status">{checkingStatus ? '正在检测本机 Codex…' : status?.codexAvailable ? '已找到本机 Codex' :
          status ? '未找到 Codex CLI' : '未连上本机学习站服务'}</span>
        <button type="button" disabled={checkingStatus} onClick={() => void detectStatus()}>重新检测</button>
      </div>
      <p className="muted">{status && !status.codexAvailable ? '安装后，在终端运行' : '如果还没登录，在终端运行'} <code>codex login</code>。</p>
      <label className="form-field">思考速度
        <select value={settings.reasoningEffort} onChange={event => {
          const value = event.target.value;
          if (value === 'low' || value === 'medium' || value === 'high') changeSettings({ reasoningEffort: value });
        }}>
          <option value="low">极速 low</option><option value="medium">均衡 medium</option><option value="high">深度 high</option>
        </select>
      </label>
      <label className="form-field">模型名（可留空）
        <input autoComplete="off" spellCheck={false} maxLength={120} placeholder="使用 Codex 默认模型"
          value={settings.codexModel} onChange={event => changeSettings({ codexModel: event.target.value })} />
      </label>
      <button className="tutor-model-pick" type="button" onClick={() => changeSettings({ codexModel: 'gpt-6.2-sol' })}>选用 gpt-6.2-sol</button>
    </div>}

    {mode === 'openai-compatible' && <div className="tutor-connection-fields">
      <label className="form-field">Base URL
        <input type="url" autoComplete="off" spellCheck={false} maxLength={2048} placeholder="https://api.openai.com/v1"
          value={settings.baseUrl} onChange={event => changeSettings({ baseUrl: event.target.value })} />
      </label>
      <label className="form-field">API Key（可留空）
        <input type="password" autoComplete="off" spellCheck={false} maxLength={4096}
          value={settings.apiKey} onChange={event => changeSettings({ apiKey: event.target.value })} />
      </label>
      <label className="form-field">Model
        <input autoComplete="off" spellCheck={false} maxLength={120} placeholder="模型名称"
          value={settings.apiModel} onChange={event => changeSettings({ apiModel: event.target.value })} />
      </label>
      <p className="muted">Key 仅存于本机浏览器设置，提问时随请求发给你填写的 API 服务。</p>
    </div>}

    {mode !== 'offline' && <>
      <p className="muted">联网提问会附上相关教材和当前联网对话。切换连接或刷新会开启新的联网对话，旧消息仍可在本机查看。若想引用旧消息，可手动复制到新问题。</p>
      <label className="tutor-connection">
        <input type="checkbox" checked={shareStudyContext} onChange={event => changeStudySharing(event.target.checked)} />
        <span><strong>随提问发送学习记录</strong><small>包括记忆本、当前作答、错题和模考摘要。切换连接或刷新后恢复为关闭。</small></span>
      </label>
    </>}
    {feedback && <p className="tutor-feedback" role="status">{feedback}</p>}
    {storageError && <p className="tutor-feedback" role="status">浏览器暂时无法保存老师设置和对话。</p>}
  </section>;
}

function TutorAnswer({ message }: { message: TutorMessage }) {
  const { closeTutor, busy, rememberReply, rememberQuiz, nextQuiz } = useTutor();
  const [messageFeedback, setMessageFeedback] = useState('');
  return <div className="tutor-answer" aria-label="老师回复">
    <TutorReplyView reply={message.content} links={message.links} references={message.references} onFollow={closeTutor} />
    {message.quiz && <QuizCard quiz={message.quiz} busy={busy} onFollow={closeTutor}
      onRemember={(quiz, status) => rememberQuiz(quiz, status, message.topic)}
      onNext={(quiz, direction) => nextQuiz(quiz, direction, message)} />}
    <div className="tutor-answer-feedback">
      <button type="button" onClick={() => setMessageFeedback(rememberReply(message, 'mastered'))}>听懂了</button>
      <button type="button" onClick={() => setMessageFeedback(rememberReply(message, 'struggling'))}>仍吃力，记进记忆本</button>
      {messageFeedback && <span className="tutor-action-feedback" role="status">{messageFeedback}</span>}
    </div>
  </div>;
}

export default function TutorDrawer() {
  const { context, closeTutor, askTutor, clearChat, stopTutor, mode, messages, draft, stage, busy, feedback, storageError,
    memory, quizMemory } = useTutor();
  const [panel, setPanel] = useState<'chat' | 'settings' | 'memory'>('chat');
  const [input, setInput] = useState('');
  const shell = useRef<HTMLElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const followDraft = useRef(true);
  const unresolved = memory.filter(note => note.status !== 'mastered').length;

  useLayoutEffect(() => {
    const active = document.activeElement;
    const panel = shell.current;
    panel?.focus({ preventScroll: true });
    function escape(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented) closeTutor();
    }
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('keydown', escape);
      if (active instanceof HTMLElement && active.isConnected && !active.matches(':disabled') &&
        (document.activeElement === document.body || panel?.contains(document.activeElement))) active.focus({ preventScroll: true });
    };
  }, [closeTutor]);

  const lastQuestion = messages.findLast(message => message.role === 'user');
  useEffect(() => { setPanel('chat'); }, [lastQuestion?.id]);
  useLayoutEffect(() => {
    const element = log.current;
    if (!element) return;
    const question = Array.from(element.children).findLast(child => child.classList.contains('tutor-user'));
    const top = question instanceof HTMLElement ? question.offsetTop - 12 : 0;
    element.scrollTop = Math.max(0, Math.min(top, element.scrollHeight - element.clientHeight));
    followDraft.current = true;
  }, [messages, panel]);
  useLayoutEffect(() => {
    if (draft && log.current && followDraft.current) log.current.scrollTop = log.current.scrollHeight;
  }, [draft]);

  const ask = (text: string) => {
    if (busy || !text.trim()) return;
    setInput('');
    void askTutor(text);
  };
  function submit(event: FormEvent) { event.preventDefault(); ask(input); }
  function enter(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    ask(input);
  }

  const boundTo = context.activeLesson ? `正在看：${context.activeLesson.title}` : context.activeQuestion ?
    `正在看：${context.activeQuestion.label}${context.activeQuestion.knowledge ? ' · ' + context.activeQuestion.knowledge : ''}` :
    context.examAttemptId ? '正在复盘：这份模考答卷' : context.route.startsWith('#/mistakes') ?
    `已读取：${context.weakSummary.mistakeCount} 道错题 · ${context.weakSummary.dueMistakes} 道已到期` : `当前页面：${context.pageTitle}`;
  const prompts = context.activeQuestion ? ['steps', 'foundation', 'warmup', 'explain', 'weaknesses'] as const :
    context.activeLesson ? ['explain', 'foundation', 'warmup', 'steps', 'weaknesses'] as const :
      ['weaknesses', 'explain', 'steps', 'foundation', 'warmup'] as const;
  const quickPrompts = prompts.map(key => key === 'foundation' && tutorContextSubject(context) === 'cs'
    ? TUTOR_PROMPTS.csFoundation : TUTOR_PROMPTS[key]);

  return <aside ref={shell} className="tutor-drawer no-print" tabIndex={-1} role="dialog" aria-labelledby="tutor-title" id="tutor-drawer">
    <header className="tutor-heading">
      <span className="tutor-avatar"><TutorIcon /></span>
      <div className="tutor-heading-title"><h2 id="tutor-title">随身老师</h2><span className="tutor-mode">{modeNames[mode]}</span></div>
      <div className="tutor-heading-actions">
        <button type="button" aria-expanded={panel === 'memory'} aria-controls={panel === 'memory' ? 'tutor-memory' : undefined}
          onClick={() => setPanel(value => value === 'memory' ? 'chat' : 'memory')}>记忆本
          {unresolved > 0 && <span className="tutor-memory-count" title={`${unresolved} 个薄弱点`} aria-hidden="true">{unresolved}</span>}
        </button>
        <button type="button" aria-expanded={panel === 'settings'} aria-controls={panel === 'settings' ? 'tutor-settings' : undefined}
          onClick={() => setPanel(value => value === 'settings' ? 'chat' : 'settings')}>设置</button>
        <button type="button" disabled={!messages.length} onClick={clearChat}>清空</button>
        <button type="button" aria-label="关闭老师抽屉" title="关闭" onClick={closeTutor}>
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true"><path d="m5 5 10 10M15 5 5 15" /></svg>
        </button>
      </div>
    </header>
    <p className="tutor-bound">{boundTo}</p>
    {panel === 'settings' ? <ConnectionSettings /> : panel === 'memory' ? <TutorMemoryPanel onPractice={note => {
      setPanel('chat');
      quizMemory(note);
    }} /> : <>
      <div className="tutor-log" ref={log} role="log" aria-label="老师对话" tabIndex={0} onScroll={event => {
        const { scrollHeight, clientHeight, scrollTop } = event.currentTarget;
        followDraft.current = scrollHeight - clientHeight - scrollTop < 36;
      }}>
        {!messages.length && <p className="tutor-intro">点一句就能问。我会从你现在看的内容讲起。</p>}
        {messages.map(message => message.role === 'user'
          ? <p className="tutor-user" key={message.id}>{message.content}</p>
          : <TutorAnswer message={message} key={message.id} />)}
        {draft && <div className="tutor-answer tutor-draft" aria-label="正在生成的老师回复" aria-live="off">
          <TutorReplyView reply={draft} onFollow={closeTutor} />
        </div>}
        {busy && !draft && <p className="tutor-progress" role="status">{stage || '老师正在想怎么讲清楚…'}</p>}
        {feedback && <p className="tutor-feedback" role="status">{feedback}</p>}
        {storageError && <p className="tutor-feedback" role="status">浏览器暂时无法保存老师设置和对话。</p>}
      </div>
      <div className="tutor-bottom">
        <div className="tutor-prompts" aria-label="快捷提问">
          {quickPrompts.map(prompt => <button key={prompt} type="button" disabled={busy} onClick={() => void askTutor(prompt)}>{prompt}</button>)}
        </div>
        <form className="tutor-input" onSubmit={submit}>
          <label className="sr-only" htmlFor="tutor-input">给老师的问题</label>
          <textarea id="tutor-input" rows={2} maxLength={tutorInputLimit} value={input} onKeyDown={enter}
            onChange={event => setInput(event.target.value)} placeholder="还有哪里没想通？" />
          {busy ? <button type="button" onClick={stopTutor}>停止</button> :
            <button type="submit" className="button-primary" disabled={!input.trim()}>发送</button>}
        </form>
      </div>
    </>}
    {panel !== 'chat' && busy && <div className="tutor-panel-status">
      <span role="status">{stage || '老师正在生成回复…'}</span>
      <button type="button" onClick={stopTutor}>停止</button>
    </div>}
  </aside>;
}

import { useId, useState, type FormEvent } from 'react';
import { gradeTutorQuizAnswer, type TutorQuizCard } from './quiz';
import { TutorReplyInline, TutorReplyView } from './render-reply';

interface QuizCardProps {
  quiz: TutorQuizCard;
  onFollow: () => void;
  onRemember: (quiz: TutorQuizCard, status: 'mastered' | 'struggling') => void;
  onNext: (quiz: TutorQuizCard, direction: 'easier' | 'harder') => void;
  busy?: boolean;
}

function InteractiveQuiz({ quiz, onFollow, onRemember, onNext, busy }: QuizCardProps) {
  const headingId = useId();
  const hintId = useId();
  const [input, setInput] = useState('');
  const [attempt, setAttempt] = useState<string>();
  const [hintOpen, setHintOpen] = useState(false);
  const [remembered, setRemembered] = useState(false);
  const graded = attempt !== undefined;
  const correct = graded && gradeTutorQuizAnswer(quiz, attempt);

  function checkAnswer(event: FormEvent) {
    event.preventDefault();
    if (!graded && input.trim()) setAttempt(input);
  }

  function remember() {
    onRemember(quiz, correct ? 'mastered' : 'struggling');
    setRemembered(true);
  }

  return <section className="tutor-quiz" aria-labelledby={headingId}>
    <header className="tutor-quiz-heading">
      <h3 id={headingId}>随堂微测卡</h3>
      <span>{quiz.difficulty === 'warmup' ? '热身' : '进阶'}</span>
    </header>
    <div className="tutor-quiz-prompt"><TutorReplyView reply={quiz.prompt} onFollow={onFollow} /></div>

    {quiz.kind === 'choice' ? <div className="tutor-quiz-options" role="group" aria-label="选择一项作答">
      {quiz.options.map(option => <button key={option.id} className="tutor-quiz-option" type="button" disabled={graded}
        aria-pressed={attempt === option.id}
        data-answer={graded && option.id === quiz.answer ? 'correct' : attempt === option.id ? 'incorrect' : undefined}
        onClick={() => setAttempt(option.id)}>
        <strong>{option.id}</strong><span><TutorReplyInline reply={option.text} /></span>
      </button>)}
    </div> : <form className="tutor-quiz-fill" onSubmit={checkAnswer}>
      <input aria-label="填写答案" placeholder="填写一个数或算式" value={input} maxLength={256} autoComplete="off"
        spellCheck={false} disabled={graded} onChange={event => setInput(event.target.value)} />
      <button type="submit" disabled={graded || !input.trim()}>检查答案</button>
    </form>}

    {!graded && <button className="tutor-quiz-hint-toggle" type="button" aria-expanded={hintOpen} aria-controls={hintId}
      onClick={() => setHintOpen(value => !value)}>{hintOpen ? '收起提示' : '先看提示'}</button>}
    <div className="tutor-quiz-hint" id={hintId} hidden={!hintOpen}>
      {hintOpen && <TutorReplyView reply={quiz.hint} onFollow={onFollow} />}
    </div>

    {graded && <div className="tutor-quiz-result" data-correct={correct}>
      <strong role="status">{correct ? '答对了' : '这题答错了'}</strong>
      {!correct && <TutorReplyView reply={`**参考答案** ${quiz.answer}`} onFollow={onFollow} />}
      <TutorReplyView reply={quiz.explanation} onFollow={onFollow} />
      <div className="tutor-quiz-actions">
        <button type="button" disabled={remembered} onClick={remember}>
          {remembered ? (correct ? '已标记为已掌握' : '已记进记忆本') : (correct ? '标记为已掌握' : '记进薄弱记忆本')}
        </button>
        <button type="button" disabled={busy} onClick={() => onNext(quiz, correct ? 'harder' : 'easier')}>
          {correct ? '再来一道进阶热身' : '再降难度出一道更简单的'}
        </button>
        {!correct && quiz.lessonHref && <a href={quiz.lessonHref} onClick={onFollow}>回讲义复习</a>}
      </div>
    </div>}
  </section>;
}

export function QuizCard(props: QuizCardProps) {
  return <InteractiveQuiz key={props.quiz.prompt} {...props} />;
}

export default QuizCard;

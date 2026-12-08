import { compareFill } from '../exam/math-answer.ts';
import type { StudyIndex } from '../types/index.ts';
import { safeTutorHref } from './links.ts';
import { csQuizBanks } from './cs-quiz.ts';
import { tutorContextSubject } from './types.ts';
import type { TutorContext } from './types.ts';

const letters = ['A', 'B', 'C', 'D'] as const;
type QuizLetter = typeof letters[number];
type QuizSubject = 'math' | 'english' | 'cs' | 'general';
type QuizOption = { id: QuizLetter; text: string };
type QuizQuestion = { prompt: string; hint: string; explanation: string } & (
  { kind: 'choice'; options: QuizOption[]; answer: QuizLetter } |
  { kind: 'fill'; options?: never; answer: string }
);

export type TutorQuizCard = QuizQuestion & {
  difficulty: 'warmup' | 'standard';
  topic: string;
  subject: QuizSubject;
  lessonHref?: string;
};

export interface QuizMemoryTopic {
  topic: string;
  subject?: QuizSubject;
  note?: string;
  lessonId?: string;
  href?: string;
  status?: 'struggling' | 'improving' | 'mastered';
}

export interface OfflineQuizOptions {
  question?: string;
  topic?: QuizMemoryTopic;
  retrieved?: readonly { id?: string; title: string; href?: string }[];
  easierThan?: TutorQuizCard;
  harderThan?: TutorQuizCard;
}

const lessonHrefPattern = /^#\/lectures\/[^/?]+\/([^/?]+)(?:\/l\d+(?:\?pack=[a-f\d]{64})?|\?line=l?\d+)?$/u;
const quizFields = new Set(['kind', 'difficulty', 'topic', 'subject', 'prompt', 'options', 'answer', 'hint', 'explanation', 'lessonHref']);
const quizOpen = /^[\t ]*(`{3,})[\t ]*quiz-json\b[^\r\n]*(?:\r?\n|$)/gimu;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function field(value: unknown, limit: number) {
  if (typeof value !== 'string' || value.length > limit) return undefined;
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value) || /<\/?[a-z][\w:-]*(?:\s[^<>]*?)?>|`{3,}[\t ]*quiz-json/iu.test(value)) return undefined;
  return value.trim() || undefined;
}

function letter(value: unknown): value is QuizLetter {
  return typeof value === 'string' && letters.some(option => option === value);
}

export function validateTutorQuizCard(value: unknown): TutorQuizCard | undefined {
  if (!record(value) || Object.keys(value).some(key => !quizFields.has(key))) return;
  const { kind, difficulty, subject, options } = value;
  if (kind !== 'choice' && kind !== 'fill') return;
  if (difficulty !== 'warmup' && difficulty !== 'standard') return;
  if (subject !== 'math' && subject !== 'english' && subject !== 'cs' && subject !== 'general') return;
  const topic = field(value.topic, 100);
  const prompt = field(value.prompt, 1100);
  const hint = field(value.hint, 650);
  const explanation = field(value.explanation, 2000);
  const answer = field(value.answer, 256);
  const lessonHref = field(value.lessonHref, 240);
  if (!topic || !prompt || !hint || !explanation || !answer) return;
  if (value.lessonHref !== undefined && !hrefLessonId(lessonHref)) return;

  const common = { difficulty, subject, topic, prompt, hint, explanation, ...(lessonHref ? { lessonHref } : {}) } as const;
  if (kind === 'fill') {
    if (options !== undefined || compareFill(answer, answer, 'scalar') !== 'equal') return;
    return { ...common, kind, answer };
  }
  if (!Array.isArray(options) || options.length !== letters.length || !letter(answer)) return;

  const cleaned: QuizOption[] = [];
  const seenOptions = new Set<string>();
  for (const option of options) {
    if (!record(option) || Object.keys(option).length !== 2 || !letter(option.id)) return;
    const optionText = field(option.text, 360);
    const identity = optionText?.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');
    if (!optionText || !identity || cleaned.some(item => item.id === option.id) || seenOptions.has(identity)) return;
    seenOptions.add(identity);
    cleaned.push({ id: option.id, text: optionText });
  }
  return { ...common, kind, answer, options: cleaned.sort((a, b) => a.id.localeCompare(b.id)) };
}

function separateQuizBlocks(rawReply: string, includeQuiz: boolean) {
  const openings = new RegExp(quizOpen);
  const content: string[] = [];
  let quiz: TutorQuizCard | undefined;
  let copied = 0;
  for (let opening = openings.exec(rawReply); opening; opening = openings.exec(rawReply)) {
    content.push(rawReply.slice(copied, opening.index));
    const close = new RegExp('^[\\t ]*`{' + opening[1].length + ',}[\\t ]*(?:\\r?\\n|$)', 'gmu');
    close.lastIndex = openings.lastIndex;
    const closing = close.exec(rawReply);
    if (!closing) return { reply: content.join('').trim(), quiz, hadBlock: true };
    const payload = rawReply.slice(openings.lastIndex, closing.index);
    if (includeQuiz && !quiz && payload.length <= 12_000) {
      try { quiz = validateTutorQuizCard(JSON.parse(payload)); }
      catch { /* Keep the teacher's surrounding text when the quiz is malformed. */ }
    }
    copied = close.lastIndex;
    openings.lastIndex = copied;
  }
  content.push(rawReply.slice(copied));
  return { reply: content.join('').trim(), quiz, hadBlock: copied > 0 };
}

export function parseTutorQuizBlock(rawReply: string): { reply: string; quiz?: TutorQuizCard } {
  const { reply, quiz, hadBlock } = separateQuizBlocks(rawReply, true);
  return { reply: hadBlock && !reply && !quiz ? '这道题没整理好，可以再让我出一道。' : reply, quiz };
}

export function stripTutorQuizBlock(rawReply: string): string {
  const { reply } = separateQuizBlocks(rawReply, false);
  // An SSE packet can end in the middle of the opening fence or its label.
  const lastLine = reply.lastIndexOf('\n') + 1;
  const unfinished = /^[\t ]*`+[\t ]*([a-z-]*)$/iu.exec(reply.slice(lastLine));
  return unfinished && 'quiz-json'.startsWith(unfinished[1].toLowerCase()) ? reply.slice(0, lastLine).trimEnd() : reply;
}

export function isTutorQuizRequest(text: string) {
  return /考考我|(?:测试|小测)一下我|随堂微测|(?:给我|想要|来|出|做|练)(?:一个|一组|个|组|一次)?(?:小测|微测)|(?:帮我|请|给我|可以)出题|(?:出|编|来|给我|再练|再做)(?:一[道组个]|几道|道).{0,28}(?:题|练习|热身)|^给我一道|(?:出|来)(?:个|套)?(?:热身题|练习题)|^出题[吧。！!？? ]*$/u.test(text.trim());
}

export function gradeTutorQuizAnswer(quiz: TutorQuizCard, input: string) {
  if (!input.trim()) return false;
  if (quiz.kind === 'choice') return input.normalize('NFKC').trim().toUpperCase() === quiz.answer;
  return compareFill(input, quiz.answer, 'scalar') === 'equal';
}

export interface QuizBank {
  topic: string;
  subject: 'math' | 'english' | 'cs';
  aliases: RegExp;
  lessonId: string;
  relatedLessons: RegExp;
  questions: readonly [QuizQuestion, QuizQuestion, QuizQuestion] |
    readonly [QuizQuestion, QuizQuestion, QuizQuestion, QuizQuestion, QuizQuestion];
}

function fill(prompt: string, answer: string, hint: string, explanation: string): QuizQuestion {
  return { kind: 'fill', prompt, answer, hint, explanation };
}

function choice(prompt: string, options: readonly [string, string, string, string], answer: QuizLetter, hint: string, explanation: string): QuizQuestion {
  return { kind: 'choice', prompt, options: options.map((text, index) => ({ id: letters[index], text })), answer, hint, explanation };
}

const tex = String.raw;
export type CsQuizFactory = [fill: typeof fill, choice: typeof choice];

// Each group begins with two small prerequisite checks, then the initial warmup
// and two applications. All questions are written for tutoring, independent of mocks.
const banks: QuizBank[] = [
  ...csQuizBanks(fill, choice),
  {
    topic: '二倍角与三角变形', subject: 'math', aliases: /二倍角|倍角|诱导公式|三角变形|单位圆|sin\s*2|cos\s*2/iu,
    lessonId: 'math.hs.s04', relatedLessons: /^math\.hs\.s04$/u,
    questions: [
      fill(tex`在 $\sin 2x=a\sin x\cos x$ 中，系数 $a$ 是多少？`, '2', '想想加法公式出现了几个相同的乘积。', tex`把 $2x$ 写成 $x+x$，就得到 $\sin x\cos x+\cos x\sin x$，所以 $a=2$。`),
      choice(tex`用加法公式展开 $\sin(x+x)$ 时，应当怎样做？`, [tex`把两个相同的乘积相加`, tex`把两个正弦直接相加`, tex`把两个余弦直接相加`, tex`把两个正弦平方相加`], 'A', '先写出正弦的加法公式。', tex`$\sin(x+x)=\sin x\cos x+\cos x\sin x$，两项相同，所以合并成 $2\sin x\cos x$。`),
      fill(tex`已知 $\sin x=\frac{3}{5}$、$\cos x=\frac{4}{5}$，求 $\sin 2x$。`, '24/25', tex`把两个数代进 $\sin 2x=2\sin x\cos x$。`, tex`$\sin 2x=2\times\frac{3}{5}\times\frac{4}{5}=\frac{24}{25}$。别漏掉最前面的 $2$。`),
      fill(tex`已知 $\cos 2x=-\frac{1}{2}$，求 $\sin^2 x$。`, '3/4', tex`用 $\cos 2x=1-2\sin^2 x$，只留一个未知量。`, tex`从 $1-2\sin^2 x=-\frac{1}{2}$ 得到 $2\sin^2 x=\frac{3}{2}$，所以 $\sin^2 x=\frac{3}{4}$。`),
      fill(tex`已知 $\cos 2x=\frac{1}{3}$，求 $\cos^2 x$。`, '2/3', tex`改用 $\cos 2x=2\cos^2 x-1$。`, tex`等号两边加 $1$ 得 $2\cos^2 x=\frac{4}{3}$，再除以 $2$ 得 $\frac{2}{3}$。`),
    ],
  },
  {
    topic: '通分与裂项', subject: 'math', aliases: /裂项|通分|分式|因式分解|望远镜求和/iu,
    lessonId: 'math.hs.s02', relatedLessons: /^math\.hs\.s0[12]$/u,
    questions: [
      fill(tex`把 $\frac{1}{2}$ 改写成分母为 $4$ 的分数，分子是多少？`, '2', '分母乘了 2，分子也乘 2。', tex`$\frac{1}{2}=\frac{1\times2}{2\times2}=\frac{2}{4}$，填分子 $2$。`),
      fill(tex`计算 $\frac{1}{2}+\frac{1}{4}$。`, '3/4', '先都写成分母为 4 的分数。', tex`$\frac{1}{2}=\frac{2}{4}$，所以两项相加得到 $\frac{3}{4}$。`),
      fill(tex`通分计算 $\frac{1}{2}-\frac{1}{3}$。`, '1/6', '把分母换成 6 再减。', tex`$\frac{1}{2}-\frac{1}{3}=\frac{3}{6}-\frac{2}{6}=\frac{1}{6}$。反过来读就是一次裂项。`),
      fill(tex`拆项计算 $\frac1{1\cdot2}+\frac1{2\cdot3}+\frac1{3\cdot4}$。`, '3/4', tex`每一项写成 $\frac1k-\frac1{k+1}$。`, tex`写成 $(1-\frac12)+(\frac12-\frac13)+(\frac13-\frac14)$，中间抵消，只剩 $1-\frac14=\frac34$。`),
      fill(tex`拆项计算 $\frac1{2\cdot3}+\frac1{3\cdot4}+\frac1{4\cdot5}$。`, '3/10', '试着只写下抵消之后剩的首尾两项。', tex`相邻项一正一负，最后只剩 $\frac12-\frac15=\frac3{10}$。`),
    ],
  },
  {
    topic: '左右极限与连续', subject: 'math', aliases: /左右极限|单侧极限|左极限|右极限|间断点|连续|极限/iu,
    lessonId: 'math.calc-up.s02', relatedLessons: /^math\.calc-up\.s0[123]$/u,
    questions: [
      fill(tex`当 $x$ 从左边靠近 $0$ 时，$\frac{1+x}{2}$ 越来越接近多少？`, '1/2', '分母一直等于 2，看看分子往哪里走。', tex`分子 $1+x$ 趋近于 $1$，所以整个式子趋近于 $\frac12$。`),
      fill(tex`当 $x$ 从右边靠近 $0$ 时，$2+x$ 越来越接近多少？`, '2', '先说出 $x$ 越来越接近什么。', tex`右边靠近只说明 $x>0$。$x$ 越来越小并接近 $0$，所以 $2+x$ 越来越接近 $2$。`),
      fill(tex`当 $x$ 靠近 $1$ 且 $x\ne1$ 时，$\frac{x^2-1}{x-1}$ 越来越接近多少？`, '2', tex`先把 $x^2-1$ 写成 $(x-1)(x+1)$。`, tex`因为 $x\ne1$，可以约去 $x-1$。留下的 $x+1$ 在左右两侧都趋近于 $2$。`),
      choice(tex`$x<0$ 时 $f(x)=1+x$，$x\ge 0$ 时 $f(x)=2+x$。$x$ 趋近 $0$ 时，$f(x)$ 的双侧极限怎样？`, ['等于 1', '等于 2', '等于 3', '不存在'], 'D', '两侧走的是不同的算式，分开算。', tex`从左边靠近得到 $1$，从右边靠近得到 $2$。两边不等，双侧极限不存在。`),
      fill(tex`令 $f(x)=\frac{x^2-4}{x-2}$（$x\ne2$），$f(2)=a$。要让它在 $x=2$ 处连续，$a$ 等于多少？`, '4', '约分求极限，再让点上的值等于极限。', tex`对于 $x\ne2$，函数等于 $x+2$，极限为 $4$。补上 $f(2)=4$ 才能连续。`),
    ],
  },
  {
    topic: '等价无穷小、泰勒与洛必达', subject: 'math', aliases: /等价无穷小|泰勒|洛必达|taylor|l['’]h[oô]pital/iu,
    lessonId: 'math.calc-up.s04', relatedLessons: /^(?:math\.calc-up\.s0[45]|math\.formulas\.s01)$/u,
    questions: [
      choice(tex`$x$ 趋近 $0$ 时，哪一项和 $\sin x$ 的比值趋近 $1$？`, [tex`$x$`, tex`$1$`, tex`$x^2$`, tex`$2x$`], 'A', '想想单位圆里角度很小时的弧长。', tex`小角度下 $\sin x$ 最先出现的项是 $x$，所以 $\frac{\sin x}{x}\to1$。`),
      choice(tex`把 $e^x$ 在 $x=0$ 展开时，常数项是哪一个？`, [tex`$0$`, tex`$1$`, tex`$x$`, tex`$\frac{x^2}{2}$`], 'B', '把 $x=0$ 代进去就能读到常数项。', tex`$e^0=1$，所以常数项是 $1$。后面带 $x$ 的各项在 $x=0$ 时都是 $0$。`),
      fill(tex`求 $\lim_{x\to0}\frac{\sin(3x)}{x}$。`, '3', tex`让分母和正弦里面用同一个量 $3x$。`, tex`$\frac{\sin(3x)}{x}=3\frac{\sin(3x)}{3x}$，后面的比值趋近于 $1$，结果是 $3$。`),
      fill(tex`求 $\lim_{x\to0}\frac{e^x-1-x}{x^2}$。`, '1/2', tex`前两项会相消，记得写到 $x^2$。`, tex`$e^x=1+x+\frac{x^2}{2}+o(x^2)$。减掉 $1+x$ 再除以 $x^2$，得到 $\frac12+o(1)$，因此极限是 $\frac12$。`),
      fill(tex`用洛必达法则求 $\lim_{x\to0}\frac{\ln(1+x)-x}{x^2}$。`, '-1/2', '先代入 0 判断未定式类型，再分别求分子和分母的导数。', tex`分子分母都趋近 $0$。分别求导后化简为 $\frac{1/(1+x)-1}{2x}=-\frac{1}{2(1+x)}$，所以极限是 $-\frac12$。`),
    ],
  },
  {
    topic: '导数与拉格朗日中值定理', subject: 'math', aliases: /拉格朗日|中值定理|导数|求导|斜率/iu,
    lessonId: 'math.calc-up.s08', relatedLessons: /^(?:math\.calc-up\.s0[678]|math\.hs\.s10|math\.formulas\.s02)$/u,
    questions: [
      fill(tex`经过 $(0,0)$ 和 $(2,4)$ 的直线，斜率是多少？`, '2', '用高度变化除以横向变化。', tex`高度增加了 $4$，横着走了 $2$，斜率为 $\frac42=2$。`),
      fill(tex`函数 $f(x)=x^2$ 在 $x=1$ 处的导数是多少？`, '2', tex`$x^2$ 的导数是 $2x$。`, tex`代入 $x=1$ 得 $f'(1)=2$。这也是这一点处切线的斜率。`),
      fill(tex`$f(x)=x^2$ 在区间 $[1,3]$ 上的平均变化率是多少？`, '4', '算右端值减左端值，再除以区间长度。', tex`$\frac{f(3)-f(1)}{3-1}=\frac{9-1}{2}=4$，这就是连接两端的割线斜率。`),
      fill(tex`对 $f(x)=x^2$ 和 $[1,4]$ 用拉格朗日中值定理。使切线斜率等于割线斜率的 $c$ 是多少？`, '5/2', tex`先算 $\frac{f(4)-f(1)}{4-1}$，再令 $f'(c)$ 等于它。`, tex`割线斜率是 $\frac{16-1}{3}=5$。由 $f'(c)=2c=5$ 得 $c=\frac52$，它在 $(1,4)$ 内。`),
      fill(tex`对 $f(x)=x^2$ 和 $[2,5]$ 用拉格朗日中值定理。中值点 $c$ 是多少？`, '7/2', '检查割线斜率和导数值有没有写反。', tex`$\frac{f(5)-f(2)}{5-2}=\frac{25-4}{3}=7$，所以 $2c=7$，得到 $c=\frac72$。`),
    ],
  },
  {
    topic: '积分、换序与极坐标', subject: 'math', aliases: /换次序|换序|穿线|极坐标|积分|面积/iu,
    lessonId: 'math.calc-down.s04', relatedLessons: /^(?:math\.calc-down\.s0[45]|math\.calc-up\.s(?:09|10|11|12)|math\.hs\.s08|math\.formulas\.s03)$/u,
    questions: [
      fill(tex`长为 $2$、宽为 $3$ 的矩形面积是多少？`, '6', '把两条边长相乘。', tex`面积是 $2\times3=6$。二重积分遇到常数时，也会用到这一步。`),
      fill(tex`计算 $\int_0^2 3\,dx$。`, '6', '把它想成高 3、宽 2 的矩形面积。', tex`常数的定积分等于高度乘区间长度，$3(2-0)=6$。`),
      fill(tex`在矩形 $[0,1]\times[0,2]$ 上，对常数 $3$ 做二重积分，结果是多少？`, '6', '整个区域上高度一样，算区域面积再乘高度。', tex`矩形面积是 $1\times2=2$，每一点的高度都是 $3$，所以二重积分是 $3\times2=6$。`),
      fill(tex`求区域 $0\le y\le x\le 1$ 上的二重积分 $\iint 1\,dx\,dy$。`, '1/2', '画出 $y=x$，看看它把单位正方形分成哪两块。', tex`区域是一半正方形。换成先积 $x$ 时，$0\le y\le 1$，$y\le x\le1$，因此 $\int_0^1(1-y)\,dy=\frac12$。`),
      fill(tex`用极坐标计算第一象限单位圆内的面积。`, 'pi/4', tex`半径 $r$ 从 $0$ 到 $1$，面积元是 $r\,dr\,d\theta$。`, tex`$\theta$ 走过 $[0,\frac\pi2]$。先算 $\int_0^1 r\,dr=\frac12$，再乘角度范围 $\frac\pi2$，得到 $\frac\pi4$。`),
    ],
  },
  {
    topic: '特征值与相似对角化', subject: 'math', aliases: /线性代数|线代|特征值|特征向量|对角化|二次型|矩阵|行列式|矩阵的秩/iu,
    lessonId: 'math.linear.s06', relatedLessons: /^math\.(?:linear\.|formulas\.s05$)/u,
    questions: [
      fill(tex`非零向量 $v$ 乘矩阵 $A$ 后变成 $Av=3v$。$v$ 对应的特征值是多少？`, '3', '看向量被放大了几倍。', tex`特征值就是满足 $Av=\lambda v$ 的倍数，这里 $\lambda=3$。`),
      choice(tex`若非零向量 $v$ 满足 $Av=-v$，发生了什么？`, ['方向相反，长度不变', '方向和长度都保持', '向量变成零', '长度变成一半'], 'A', '看看乘以负一会怎样。', tex`特征值为 $-1$，所以 $v$ 反向，长度乘以 $|-1|=1$。`),
      fill(tex`对角矩阵 $\begin{pmatrix}2&0\\0&5\end{pmatrix}$ 的较大特征值是多少？`, '5', '作用在坐标轴上时，只会把相应坐标乘一个常数。', tex`在两条坐标轴上分别放大 $2$ 倍与 $5$ 倍，所以特征值为 $2,5$，较大的是 $5$。`),
      choice(tex`矩阵 $\begin{pmatrix}2&1\\0&3\end{pmatrix}$ 有两个不同的特征值。它能相似对角化吗？`, ['能，两个不同的特征值给出两条线性无关的特征向量', '不能，因为右上角不为零', '不能，因为行列式不为零', '只有特征值相同才可以'], 'A', '找对角化需要的两条独立特征向量。', tex`上三角矩阵的特征值为 $2$ 和 $3$。不同特征值对应的向量线性无关，凑够两条就可以相似对角化。`),
      fill(tex`上三角矩阵 $\begin{pmatrix}4&1\\0&-2\end{pmatrix}$ 的两个特征值相乘是多少？`, '-8', '上三角矩阵可以从对角线读出特征值。', tex`特征值为 $4,-2$，乘积为 $-8$，也就是该矩阵的行列式。`),
    ],
  },
  {
    topic: '条件概率与贝叶斯', subject: 'math', aliases: /贝叶斯|条件概率|全概率|概率论|联合密度|概率分布|正态分布|古典概率|概率/iu,
    lessonId: 'math.prob.s01', relatedLessons: /^math\.(?:prob\.|hs\.s11$|formulas\.s06$)/u,
    questions: [
      fill(tex`有 $4$ 张卡片，其中 $2$ 张是红色。等可能抽一张，抽到红卡片的概率是多少？`, '1/2', '先数红卡片，再除以卡片总数。', tex`有 $2$ 张符合要求，一共 $4$ 张，概率为 $\frac24=\frac12$。`),
      fill(tex`袋中有 $3$ 个红球、$1$ 个蓝球，大小相同。随机抽一个，抽到红球的概率是多少？`, '3/4', '分母是袋里所有等可能的球数。', tex`红球有 $3$ 个，全部球有 $4$ 个，所以概率是 $\frac34$。`),
      fill(tex`随机抽一张卡片。事件 $B$ 是“抽到红卡”，共有 $6$ 张红卡，其中 $3$ 张印有星星。已知抽到红卡，抽到星星的概率是多少？`, '1/2', '「已知抽到红卡」后，总范围只剩下红卡。', tex`条件 $B$ 把分母缩成 $6$ 张红卡；其中 $3$ 张有星星，所以概率是 $\frac36=\frac12$。`),
      fill(tex`甲盒与乙盒被选中的概率各为 $\frac12$。甲盒抽到红球的概率是 $\frac34$，乙盒是 $\frac14$。已抽到红球，算它来自甲盒的概率。`, '3/4', '分母要算两只盒子抽得红球的总概率。', tex`甲且红为 $\frac12\cdot\frac34=\frac38$，乙且红为 $\frac18$，所以红球来自甲盒的条件概率是 $\frac{3/8}{3/8+1/8}=\frac34$。`),
      fill(tex`工厂生产的产品中，甲线和乙线各占一半。甲线、乙线次品概率分别为 $\frac1{10}$ 和 $\frac3{10}$。抽到次品，来自乙线的概率是多少？`, '3/4', '先分别算是两条线次品的概率，再以全体次品为分母。', tex`甲线次品占 $\frac1{20}$，乙线次品占 $\frac3{20}$。只看次品，乙线占 $\frac{3/20}{4/20}=\frac34$。`),
    ],
  },
  {
    topic: '定语从句', subject: 'english', aliases: /定语从句|关系从句|先行词|relative\s+clause|\bwhich\b|\bwhose\b/iu,
    lessonId: 'en.grammar.s06', relatedLessons: /^en\.(?:grammar\.s06|sentences\.s(?:03|14|20))$/u,
    questions: [
      choice('在 “the book which I read” 里，which 接回哪个词？', ['book', 'I', 'read', 'the'], 'A', '先找需要补充说明的名词。', 'which 接回 book，which I read 告诉我们「我读的那本书」。'),
      choice('在 “The girl who called me is here.” 里，who 指谁？', ['me', 'the girl', 'here', 'called'], 'B', '问自己「是谁打了电话」。', '打电话的是 the girl。who 把 called me 接在 girl 后，说明是哪一个女孩。'),
      choice('先暂时拿走 “who fixed the bike”。“The student who fixed the bike left early.” 的主干是哪句？', ['The bike left early.', 'The student fixed left.', 'The student left early.', 'Who left the bike?'], 'C', '定语从句给 student 加说明，主干仍需要自己的动词。', '主语是 The student，谓语是 left。who fixed the bike 说明学生是谁，拿走后主干不变。'),
      choice('在 “The report, which the students discussed yesterday, was published today.” 中，哪个动作属于主句？', ['discussed', 'students', 'yesterday', 'was published'], 'D', '先把成对逗号夹住的补充说明收起来。', '逗号内的从句补充说明 report。主干是 The report was published today，所以主句动作是 was published。'),
      choice('在 “The book that the student who won the prize borrowed is here.” 中，borrowed 在说什么？', ['奖品借走了学生', '获奖的学生借了这本书', '这本书借了奖品', '学生把奖品借给了书'], 'B', '先把 who won the prize 连回 student，再读外层。', '内层 who won the prize 修饰 student。外层 that the student borrowed 修饰 book，that 在 borrowed 后充当被借的东西。'),
    ],
  },
  {
    topic: '非谓语与句子骨架', subject: 'english', aliases: /非谓语|过去分词|现在分词|不定式|词性|句子骨架|\bparticiple\b|\binfinitive\b/iu,
    lessonId: 'en.grammar.s05', relatedLessons: /^en\.(?:grammar\.s0[125]|sentences\.s(?:04|05|10|12))$/u,
    questions: [
      choice('在 “The bird is flying.” 里，哪个词和 flying 一起构成完整的谓语？', ['The', 'bird', 'is', 'flying'], 'C', '先找跟着主语变化的那个词。', 'is 会随主语变化，is flying 合起来表示这只鸟正在飞。'),
      choice('“She went to town to buy books.” 中，to buy books 主要告诉我们什么？', ['去的目的', '谁去了', '什么时候去', '城市名称'], 'A', '试着把它读成「为了……」。', '句子主干是 She went to town，to buy books 补充说明去镇上的目的。'),
      choice('“The books written for children sell well.” 的主句谓语是哪一个？', ['written', 'for', 'children', 'sell'], 'D', '先把 written for children 当成 books 的小标签。', 'written for children 说明是写给孩子的书，真正的主干是 The books sell well。'),
      choice('“Seeing the rain, Mia took an umbrella.” 中，谁看见了雨？', ['umbrella', 'Mia', 'the rain', '句子没有交代'], 'B', '句首这段省掉的人，通常和主句主语相同。', '主句主语是 Mia。Seeing the rain 表示她先看到了雨，后面才拿伞。'),
      choice('“Asked about the report, the researcher paused.” 中，研究者和 asked 的关系是什么？', ['研究者问了别人', '研究者被问到了', '报告自己发问', 'paused 是被询问的对象'], 'B', '过去分词 asked 前可以想象补上 “When the researcher was”。', '还原为 When the researcher was asked about the report。被询问的是研究者，主句动作是 paused。'),
    ],
  },
  {
    topic: '倒装、虚拟与长句切分', subject: 'english', aliases: /切豆腐|长难句|长句|找主干|倒装|虚拟语气|同位语|inversion|subjunctive/iu,
    lessonId: 'en.sentences.s01', relatedLessons: /^en\.(?:sentences\.|grammar\.s0[347]$|reading\.)/u,
    questions: [
      choice('在 “The bag on the table is mine.” 里，谁是主语的核心词？', ['table', 'mine', 'bag', 'on'], 'C', '先盖住 on the table。', 'on the table 给 bag 加位置说明。主干是 The bag is mine，核心词是 bag。'),
      choice('把 “Never have I heard this story.” 的词序放回去，哪句合适？', ['I have never heard this story.', 'I never this story have heard.', 'This story has heard me.', 'Never heard have I this story.'], 'A', '先找人称主语 I 和动词 have heard。', 'Never 放在句首触发倒装。放回原位后是 I have never heard this story。'),
      choice('先暂时收起两个逗号之间的部分。“The plan, after months of discussion, finally passed.” 的主干是什么？', ['Months passed.', 'The plan finally passed.', 'Discussion passed the plan.', 'Finally the discussion.'], 'B', 'after months of discussion 说明用了多久。', '收起时间说明后，The plan 是主语，passed 是谓语，finally 说明最终通过。'),
      choice('“Had I known about the change, I would have stayed.” 表示什么？', ['我当时知道变化，所以留下了', '我现在一定会留下', '我当时不知道变化，假设知道就会留下', '变化还没发生，我还在决定'], 'C', '把 Had I known 换回 If I had known。', 'If I had known 是对过去的假设，would have stayed 说明假设成立时的结果。'),
      choice('“The claim that the project would save time surprised the team.” 中，that 引出的部分在做什么？', ['补充 claim 的具体内容', '表示 team 的地点', '告诉我们惊讶发生的时间', '补上主语 claim 的一个动作宾语'], 'A', '试着回答「这项主张具体说了什么」。', 'that the project would save time 说出 claim 的内容。主干是 The claim surprised the team。'),
    ],
  },
  {
    topic: '词根与熟词在语境中的含义', subject: 'english', aliases: /词汇|词义|词根|熟词僻义|背词|单词|vocabulary|\baddress\b|\bconduct\b/iu,
    lessonId: 'en.vocab.s03', relatedLessons: /^en\.(?:vocab\.|reading\.s05$)/u,
    questions: [
      choice('在 “conduct an experiment” 中，conduct 最接近哪个意思？', ['购买', '否认', '开展', '中断'], 'C', 'an experiment 是实验，动词在告诉我们对实验做了什么。', 'conduct 在这里作动词，和 an experiment 搭配表示「开展实验」。'),
      choice('单词 review 中的 re- 可以提示哪层意思？', ['再次', '在……之前', '在……之间', '不'], 'A', '想想 reread 的动作做了几遍。', 're- 在 review 和 reread 里都表示「再一次」。review 可以表示回头再看。'),
      choice('在 “The team must address the problem today.” 中，address 的意思是什么？', ['寄到某地址', '处理', '演讲', '抄写'], 'B', '先看 address 后面接的是 the problem。', 'the problem 是要处理的问题。address 在这里是「处理、着手解决」，按动词和宾语的搭配来读。'),
      choice('“The experiment yielded unexpected results.” 中，yielded 最接近哪个意思？', ['让步于', '把路让给', '拒绝', '产生'], 'D', '宾语是 results，看看实验和结果的关系。', '实验产生结果，所以 yield 在这里取「产出、产生」义。结果是褒是贬由 unexpected 之外的语境决定。'),
      choice('“The new system is subject to regular checks.” 中，subject to 在说什么？', ['把定期检查当研究主题', '需要接受定期检查', '定期检查属于另一个系统', '由主语发起定期检查'], 'B', '把 is subject to 连成一块看。', 'be subject to 表示「需要受……约束或接受……」。这里说新系统需要接受定期检查。'),
    ],
  },
];

const defaultMath = banks.find(bank => bank.lessonId === 'math.calc-up.s02');
const defaultEnglish = banks.find(bank => bank.lessonId === 'en.sentences.s01');
const defaultCs = banks.find(bank => bank.lessonId === 'cs.pre.pre04');

function namedBank(text?: string) {
  if (!text) return;
  let best: QuizBank | undefined;
  let longest = 0;
  for (const bank of banks) {
    const match = bank.aliases.exec(text);
    if (match && match[0].length > longest) {
      best = bank;
      longest = match[0].length;
    }
  }
  return best;
}

function hrefLessonId(href?: string) {
  return href && safeTutorHref(href) ? lessonHrefPattern.exec(href)?.[1] : undefined;
}

function lessonBank(id?: string) {
  return id ? banks.find(bank => bank.relatedLessons.test(id)) : undefined;
}

function pickQuestion(bank: QuizBank, options: OfflineQuizOptions) {
  const previous = options.easierThan ?? options.harderThan;
  const position = previous ? bank.questions.findIndex(question => question.prompt === previous.prompt) : -1;
  if (bank.questions.length === 3) {
    if (options.easierThan) return previous?.difficulty === 'standard' || position === 0 ? 1 : 0;
    return options.harderThan || /进阶|标准|难一点|难一些/u.test(options.question ?? '') ? 2 : 1;
  }
  if (options.easierThan) {
    if (position === 0) return 1;
    if (position >= 3 || (position < 0 && previous?.difficulty === 'standard')) return 2;
    return 0;
  }
  if (options.harderThan) {
    if (position === 0 || position === 1) return 2;
    return position === 3 ? 4 : 3;
  }
  return /进阶|标准|难一点|难一些/u.test(options.question ?? '') ? 3 : 2;
}

export function buildOfflineQuiz(context: TutorContext, index: Pick<StudyIndex, 'lessons'>, memory: readonly QuizMemoryTopic[], options: OfflineQuizOptions = {}): TutorQuizCard | undefined {
  if (context.examLocked) return;

  const previous = options.easierThan ?? options.harderThan;
  const target = options.topic ?? previous;
  const explicitHref = options.topic?.href ?? previous?.lessonHref;
  const explicitId = options.topic?.lessonId ?? hrefLessonId(explicitHref);
  const explicitBank = namedBank(target?.topic) ?? lessonBank(explicitId) ??
    namedBank(options.topic?.note) ?? namedBank(options.question);
  const activeQuestion = context.activeQuestion;
  const activeId = context.activeLesson?.id ?? activeQuestion?.remediate?.[0];
  const activeBank = namedBank(activeQuestion?.knowledge) ?? lessonBank(activeId) ?? namedBank(context.activeLesson?.title);
  const hits = options.retrieved ?? [];
  const hitLessonId = (entry: typeof hits[number]) => hrefLessonId(entry.href) ?? entry.id;
  const matchedHit = hits.find(entry => lessonBank(hitLessonId(entry)) || namedBank(entry.title));
  const retrievedBank = matchedHit && (lessonBank(hitLessonId(matchedHit)) ?? namedBank(matchedHit.title));
  const contextSubject = tutorContextSubject(context);
  const subject = !target?.subject || target.subject === 'general' ? contextSubject ?? 'math' : target.subject;
  const learnerTopic = memory.find(entry => entry.status !== 'mastered' &&
    (subject !== 'cs' || entry.subject === 'cs') &&
    (lessonBank(entry.lessonId ?? hrefLessonId(entry.href)) || namedBank(entry.topic)));
  const learnerId = learnerTopic?.lessonId ?? hrefLessonId(learnerTopic?.href);

  const eligible = (bank?: QuizBank) => bank && (bank.lessonId !== 'math.prob.s01' || context.track.math === '301') ? bank : undefined;
  let contextualBank: QuizBank | undefined;
  if (!target) {
    contextualBank = eligible(activeBank) ?? eligible(retrievedBank) ?? eligible(namedBank(learnerTopic?.topic) ?? lessonBank(learnerId));
  } else if (!target.subject || target.subject === 'general' || target.subject === retrievedBank?.subject) {
    contextualBank = retrievedBank;
  }
  const bank = explicitBank ?? contextualBank ?? (subject === 'cs' ? defaultCs : subject === 'english' ? defaultEnglish : defaultMath);
  if (!bank) return;

  const relatedHitId = hits.map(hitLessonId).find(id => id && bank.relatedLessons.test(id));
  const preferredIds = explicitBank ? [explicitId, relatedHitId, activeId, learnerId] : [explicitId, activeId, relatedHitId, learnerId];
  const preferredId = preferredIds.find(id => id && bank.relatedLessons.test(id));
  const knownLesson = index.lessons.find(lesson => lesson.id === preferredId) ?? index.lessons.find(lesson => lesson.id === bank.lessonId);
  const lessonHref = knownLesson ? `#/lectures/${knownLesson.doc}/${knownLesson.id}` : undefined;
  const position = pickQuestion(bank, options);
  const question = bank.questions[position];
  if (!question) return;
  return {
    ...question,
    difficulty: position < (bank.questions.length === 3 ? 2 : 3) ? 'warmup' : 'standard',
    topic: target?.topic ?? bank.topic,
    subject: bank.subject,
    ...(lessonHref ? { lessonHref } : {}),
  };
}

import { localDay } from '../progress/calendar.ts';
import { compatibleAttemptPack } from '../progress/model.ts';
import { inScope } from '../types/index.ts';
import type { Attempt, Collection, LessonLink, Progress, QuestionLink, StudyIndex, Subject } from '../types/index.ts';
import { buildOfflineQuiz, isTutorQuizRequest } from './quiz.ts';
import { bestCsTutorConcept, type TutorRetrievedChunk } from './retrieval.ts';
import { TUTOR_PROMPTS, tutorContextSubject, tutorSubjectFromId } from './types.ts';
import type {
  TutorContext, TutorExamSummary, TutorLink, TutorQuestion, TutorReply, TutorWeakSummary, TutorWeakTopic,
} from './types.ts';

const entities: Record<string, string> = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: ' ', quot: '"' };

function decodeEntities(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (original, entity: string) => {
    if (!entity.startsWith('#')) return entities[entity] ?? original;
    const code = /^#x/i.test(entity) ? Number.parseInt(entity.slice(2), 16) : Number(entity.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : original;
  });
}

// The compiler emits both the visual KaTeX spans and the original TeX in a MathML annotation.
// Read the source of each formula once so that the reply can render it at its own size.
export function materialText(value = ''): string {
  if (!/<[a-z]/i.test(value)) return value.trim();
  const output: string[] = [];
  let hiddenSpans = 0;
  let inMath = false;
  let displayMath = false;
  let tex: string[] | undefined;
  const tokens = value.matchAll(/<!--[\s\S]*?-->|<\/?[a-z][^<>]*>|[^<]+|</gi);

  for (const [token] of tokens) {
    if (hiddenSpans) {
      if (/^<span\b/i.test(token)) hiddenSpans += 1;
      if (/^<\/span\b/i.test(token)) hiddenSpans -= 1;
      continue;
    }
    if (tex) {
      if (/^<\/annotation\b/i.test(token)) {
        const formula = decodeEntities(tex.join('')).trim();
        if (formula) output.push(displayMath ? `\n$$\n${formula}\n$$\n` : `$${formula}$`);
        tex = undefined;
        displayMath = false;
      } else tex.push(token);
      continue;
    }
    if (inMath) {
      if (/^<annotation\b[^>]*application\/x-tex/i.test(token)) tex = [];
      if (/^<\/math\b/i.test(token)) inMath = false;
      continue;
    }
    if (/^<span\b[^>]*class="katex-html"/i.test(token)) hiddenSpans = 1;
    else if (/^<span\b[^>]*class="katex-display"/i.test(token)) displayMath = true;
    else if (/^<math\b/i.test(token)) inMath = true;
    else if (/^<\/(p|li|h[1-6]|tr|blockquote|pre|div)\b|^<br\b/i.test(token)) output.push('\n');
    else if (/^<\/(td|th)\b/i.test(token)) output.push(' · ');
    else if (token === '<' || !token.startsWith('<')) output.push(decodeEntities(token));
  }
  return output.join('').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

function inlineMaterial(value?: string) {
  return materialText(value).replace(/\$\$\s*([\s\S]*?)\s*\$\$/g, (_, tex: string) => `$${tex.replace(/\s+/gu, ' ')}$`);
}

function excerpt(value: string, limit: number) {
  const text = value.replace(/\s+/gu, ' ').trim();
  if (text.length <= limit) return text;
  const parts = text.match(/\$(?:\\.|[^$\\])+\$|[^$]+|\$/gu) ?? [];
  let result = '';
  for (const part of parts) {
    if (result.length + part.length <= limit) {
      result += part;
      continue;
    }
    if (!part.startsWith('$')) result += part.slice(0, limit - result.length);
    break;
  }
  return result.trimEnd() ? `${result.trimEnd()}…` : '';
}

function materialParts(value?: string) {
  return inlineMaterial(value).split(/\r?\n/u).map(part => part.trim()).filter(Boolean);
}

function materialExcerpt(value?: string, limit = 170) {
  return excerpt(inlineMaterial(value), limit);
}

type IndexedQuestion = { collection: Collection; question: QuestionLink };

function questionIndex(index: StudyIndex) {
  return new Map(index.collections.flatMap(collection => collection.questions.map(question =>
    [question.id, { collection, question }] as const,
  )));
}

const distractorReasons = new Set(['偷换概念', '无中生有', '以偏概全', '因果倒置', '过度推断', '正反混淆']);
const reasonAdvice: Record<string, string> = {
  条件漏读: '先把题里写了的范围、正负和限制圈起来，每算一步都看有无漏掉一条。',
  方法: '先用一句话说题目要你求什么，再找讲义哪道例题的第一步也在求这个。',
  计算: '一行只做一次变形。去括号和约分后各停一下，检查每一项的符号。',
  词义: '把词的熟义和它在这句里真正的意思都写下来，再用上下文选一个。',
  主干: '把修饰先遮住，只读“谁＋做什么”，再把修饰一块一块放回去。',
  定位: '先在题干圈一个容易找到的词，回原文划出能直接证明答案的那一句。',
  干扰项: '把原句和错选项并排写，找出哪一个词换了对象、范围或因果。',
  时间: '先记自己在哪一步耗时。下一次到预设时间就先跳过，做完会的再回来。',
  猜对: '把这题遮住答案再做一次，并写下能证明答案的等式或原句。',
  未标错因: '挑一题独立重做，写下第一次走偏的那一行或漏掉的那个词。',
};

function examLosses(attempt: Attempt) {
  return Object.entries(attempt.scores).flatMap(([id, score]) => {
    if (score.score2 === null || score.max2 === null || score.score2 >= score.max2) return [];
    return [{ id, lost2: score.max2 - score.score2 }];
  });
}

function timedResult(attempt: Attempt, index: StudyIndex) {
  if (attempt.deadlineAt === null || attempt.status === 'in-progress') return;
  return index.collections.find(collection => collection.id === attempt.owner && collection.code
    && compatibleAttemptPack(index, collection, attempt));
}

function weakTopics(index: StudyIndex, questions: Map<string, IndexedQuestion>, lost: Map<string, number>) {
  const lessons = new Map(index.lessons.map(lesson => [lesson.id, lesson]));
  const topics = new Map<string, TutorWeakTopic>();
  for (const [questionId, lost2] of lost) {
    const entry = questions.get(questionId);
    if (!entry) continue;
    const { question, collection } = entry;
    const lesson = question.remediate.map(id => lessons.get(id)).find(Boolean);
    const title = lesson?.title ?? question.knowledge ?? collection.title;
    const key = lesson?.id ?? title;
    const topic = topics.get(key) ?? { title, count: 0, lost2: 0, lessonId: lesson?.id, questionId, owner: collection.id };
    topic.count += 1;
    topic.lost2 += lost2;
    topics.set(key, topic);
  }
  return [...topics.values()].sort((a, b) => b.count - a.count || b.lost2 - a.lost2 || a.title.localeCompare(b.title, 'zh-CN'));
}

function summarizeExam(index: StudyIndex, attempt: Attempt, collection: Collection, questions: Map<string, IndexedQuestion>): TutorExamSummary {
  return {
    id: attempt.id,
    title: collection.title,
    score2: Object.values(attempt.scores).reduce((sum, mark) => sum + (mark.score2 ?? 0), 0),
    max2: collection.max2 ?? 0,
    pending: Object.values(attempt.scores).filter(mark => mark.status === 'review' || mark.status === 'rubric').length,
    weakTopics: weakTopics(index, questions, new Map(examLosses(attempt).map(({ id, lost2 }) => [id, lost2])))
      .sort((a, b) => b.lost2 - a.lost2).slice(0, 3),
  };
}

export function summarizeTutorExam(index: StudyIndex, progress: Progress, attemptId: string) {
  const attempt = progress.attempts[attemptId];
  const paper = attempt && timedResult(attempt, index);
  return attempt && paper ? summarizeExam(index, attempt, paper, questionIndex(index)) : undefined;
}

export function summarizeWeaknesses(index: StudyIndex, progress: Progress, now = Date.now()): TutorWeakSummary {
  const today = localDay(now, progress.settings.timeZone);
  const questions = questionIndex(index);
  const mistakes = Object.entries(progress.mistakes);
  const losses = new Map(mistakes.map(([id]) => [id, 0]));
  const draftReasons = new Map<string, number>();
  for (const [, mistake] of mistakes) {
    const grouped = new Set(mistake.reasons.map(reason => distractorReasons.has(reason) ? '干扰项' : reason));
    if (grouped.size === 0) grouped.add('未标错因');
    for (const reason of grouped) draftReasons.set(reason, (draftReasons.get(reason) ?? 0) + 1);
  }

  const latest = Object.values(progress.attempts)
    .sort((a, b) => (b.submittedAt ?? b.startedAt) - (a.submittedAt ?? a.startedAt))
    .find(attempt => timedResult(attempt, index));
  const paper = latest && timedResult(latest, index);
  if (latest && paper) {
    for (const { id, lost2 } of examLosses(latest)) losses.set(id, lost2);
  }
  return {
    mistakeCount: mistakes.length,
    dueMistakes: mistakes.filter(([, mistake]) => mistake.due <= today).length,
    reviewDueCount: Object.values(progress.reviews).filter(review => review.due <= today).length,
    topReasons: [...draftReasons.entries()].map(([reason, count]) => ({ reason, count }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason, 'zh-CN')),
    weakTopics: weakTopics(index, questions, losses).slice(0, 3),
    recentExam: latest && paper ? summarizeExam(index, latest, paper, questions) : undefined,
  };
}

function lectureLink(index: StudyIndex, id: string | undefined, verb = '读讲义'): TutorLink | undefined {
  const lesson = index.lessons.find(entry => entry.id === id);
  if (lesson) return { href: `#/lectures/${lesson.doc}/${lesson.id}`, label: `${verb} · ${lesson.title}` };
}

function practiceLink(index: StudyIndex, subject: Subject, progress: Progress, lesson?: LessonLink, exclude?: string) {
  const choices = index.collections.filter(collection => collection.subject === subject && !collection.code && inScope(collection.scope, progress.settings));
  for (const collection of choices) {
    const question = collection.questions.find(entry => entry.id !== exclude && inScope(entry.scope, progress.settings)
      && (!lesson || entry.remediate.includes(lesson.id)));
    if (question) return { href: `#/practice/${collection.id}/${question.id}`, label: `做一道练习 · ${collection.title} ${question.label}` };
  }
}

function retryLink(index: StudyIndex, owner: string | undefined, id: string | undefined): TutorLink | undefined {
  const collection = index.collections.find(entry => entry.id === owner);
  const question = collection?.questions.find(entry => entry.id === id);
  if (collection && question) return { href: `#/practice/${collection.id}/${question.id}`, label: `独立重做 · ${question.label}` };
}

function links(...options: (TutorLink | undefined)[]) {
  return [...new Map(options.filter((link): link is TutorLink => Boolean(link)).map(link => [link.href, link])).values()];
}

const mistakesLink: TutorLink = { href: '#/mistakes', label: '回错题本写下一处卡点' };

interface TeachingExample {
  aliases?: RegExp;
  idea: string;
  question: string;
  answer: string;
}

const examples: Record<string, TeachingExample> = {
  'cs.pre.pre04': {
    idea: '变量像一个格子。取地址是读格子的门牌号，解引用是拿着门牌号去读或改里面的值。',
    question: '执行 `int x = 3; int *p = &x; *p = 7;` 后，x 是多少？',
    answer: 'x 是 7。p 保存 x 的地址，所以给 *p 赋值就是在改 x。',
  },
  'cs.pre.pre07': {
    idea: '二进制从右往左每移一位，位权翻一倍。每位填 0 或 1，再把填了 1 的位权相加。',
    question: '二进制 1010 对应十进制多少？',
    answer: '十进制 10。只有权重为 8 和 2 的两位填了 1。',
  },
  'cs.pre.pre08': {
    idea: String.raw`固定 $n$ 位时，最低位的权重从 1 开始翻倍，最高位按负权重 $-2^{n-1}$ 算。`,
    question: '4 位补码 1101 表示几？',
    answer: String.raw`最高位是 $-8$，其余两位贡献 $4$ 和 $1$，所以 $-8+4+1=-3$。`,
  },
  'cs.ds.ds01': {
    idea: '把新节点插在 p 后面时，先让它指向原来的后继，再把 p 的箭头接到新节点。这样后半段还找得到。',
    question: '原来是 A → B → C。要让 X 插到 A 后面，第一根箭头怎么接？',
    answer: '先接 X → B，再接 A → X，最后得到 A → X → B → C。',
  },
  'cs.co.co07': {
    idea: '把地址从低位开始切。块内偏移选块里的字节，组号选要查的那组，标记判断这组里有没有目标块。',
    question: '每块 16 字节，Cache 有 8 组，地址为 32 位。偏移、组号和标记分别占几位？',
    answer: '偏移 4 位，组号 3 位，标记 25 位。16 等于 2 的四次方，8 等于 2 的三次方，剩下都归标记。',
  },
  'cs.os.os05': {
    idea: '把计数信号量想成同一类资源的剩余票数。P 要领一张票，V 归还或补上一张票。拿不到票就等。',
    question: '5 格的缓冲区一开始是空的。记录空格和成品的信号量分别从几开始？',
    answer: '空格从 5 开始，成品从 0 开始。生产者先等空格，放入成品后再增加成品数量。',
  },
  'cs.os.os10': {
    idea: '把虚拟地址拆成页号和页内偏移。页号查到物理页框，偏移告诉你往页框里走几字节。',
    question: '页大小为 4 KiB、按字节编址，低几位是页内偏移？',
    answer: '低 12 位。4 KiB 是 4096 字节，正好需要 12 位来编号。',
  },
  'cs.net.net07': {
    idea: '斜杠后的数字告诉你要比较地址的前多少位。先找所有匹配的路线，再从中选前缀最长的一条。',
    question: '目标是 10.0.1.7，10.0.0.0/16 和 10.0.1.0/24 都匹配，选哪条？',
    answer: '选 10.0.1.0/24。它要求前 24 位匹配，定位范围比 /16 更小。',
  },
  'math.hs.s01': {
    aliases: /因式分解|提公因式|展开括号|平方差/u,
    idea: '展开像拆一包东西，括号外的数要乘到里面的每一样。因式分解像装回去，把每一项都有的东西先提到包外。',
    question: '把 $2(x+3)$ 展开。', answer: '$2x+6$。$2$ 既乘 $x$，也乘 $3$。',
  },
  'math.hs.s02': {
    aliases: /通分|裂项/u,
    idea: '半块饼和四分之一块饼要按同一种大小来数。半块等于两小块，再加一小块，就是四分之三。',
    question: '算 $\\frac12+\\frac14$。', answer: '$\\frac34$。先把 $\\frac12$ 写成 $\\frac24$。',
  },
  'math.hs.s03': {
    aliases: /对数|指数|幂函数/u,
    idea: '把对数当作把乘方题倒过来问。$2^3=8$，那么“$2$ 要多少次方才到 $8$？”的答案就是 $3$。',
    question: '$\\log_2 4$ 等于多少？', answer: '$2$，因为 $2^2=4$。',
  },
  'math.hs.s04': {
    aliases: /弧度|单位圆|三角变形/u,
    idea: '走半圈这个动作可以叫 $180^\\circ$，也可以叫 $\\pi$ 弧度。换单位时，走的那段路没有变。',
    question: '走四分之一圈，换成弧度是多少？', answer: '$\\frac{\\pi}{2}$。它是半圈的一半。',
  },
  'math.hs.s08': {
    idea: '先想象在地图上找点。直角坐标报“右几步、上几步”，极坐标报“朝哪个方向、走多远”。',
    question: '从原点沿 $x$ 轴正方向走 $2$ 步，坐标是什么？', answer: '$(2,0)$。横着走了 $2$ 步，竖直方向没动。',
  },
  'math.hs.s09': {
    aliases: /点乘|叉乘|点积/u,
    idea: '把向量想成一张走路指令，$(2,1)$ 就是右走两步、上走一步。相加要把横着和竖着的步数分别加。',
    question: '把 $(2,1)$ 和 $(-1,2)$ 相加。', answer: '$(1,3)$。横向 $2-1=1$，纵向 $1+2=3$。',
  },
  'math.hs.s10': {
    aliases: /差商|平均变化率|斜率/u,
    idea: '上坡时，同样往前走一米，坡越陡，长高越多。先用“高度差÷水平距离”算一段的斜率，再想象把这段距离缩短。',
    question: '直线经过 $(1,3)$ 和 $(3,7)$。横向走了多远？高度升了多少？', answer: '横向走 $2$，高度升 $4$，斜率是 $4/2=2$。',
  },
  'math.hs.s11': {
    aliases: /排列组合|古典概率/u,
    idea: '数法时先问“换顺序算新的结果吗？”排队时调换位置会变成另一队，挑两个人做同一件事时则还是这两个人。',
    question: '甲、乙、丙三人中选两人一起值日，不分先后。有几种选法？', answer: '$3$ 种，甲乙、甲丙、乙丙。',
  },
  'math.calc-up.s01': {
    aliases: /定义域|复合函数|分段函数/u,
    idea: '把函数想成自动售货机。定义域就是它收哪些硬币。题里每个限制都相当于一个入口，能同时通过所有入口的数才可以放进去。',
    question: '在 $f(x)=\\sqrt{x}$ 里，$x=-1,0,4$ 哪些能放进去？', answer: '$0$ 和 $4$ 可以。实数里开平方时，根号内必须满足 $x\\ge 0$。',
  },
  'math.calc-up.s02': {
    aliases: /左右极限|左极限|右极限|连续|间断点/u,
    idea: '把横轴想成一条路，把函数值当成脚下的高度。先从左边走近路口，看看脚下接近多高。再换右边。两边接近同一个高度，才有这点的极限。最后单独看路口本身有多高，那是一点的函数值。',
    question: '设 $x<0$ 时 $f(x)=1$，$x\\ge 0$ 时 $f(x)=2$。从两侧靠近 $0$ 各读到几？',
    answer: '左边一直是 $1$，右边一直是 $2$。左右数字不同，所以 $x=0$ 处极限不存在。',
  },
  'math.calc-up.s04': {
    aliases: /洛必达|等价无穷小|极限/u,
    idea: '遇到极限，先代一下看卡在哪里。像 $\\frac{x(x+2)}{x}$ 这种，靠近零的路上 $x\\ne 0$，可以先约掉，再看剩下的式子靠近多少。',
    question: '当 $x\\ne 0$ 时，$\\frac{x(x+3)}{x}$ 能化成什么？靠近 $0$ 时它接近几？', answer: '化成 $x+3$，所以靠近 $3$。',
  },
  'math.calc-up.s06': {
    aliases: /求导|链式法则/u,
    idea: '先算一小段里函数值变了多少，再除以横向走的距离。距离越来越短时，得到的是那一点的变化快慢。',
    question: '把 $f(x)=x^2$ 放进差商 $\\frac{f(x+h)-f(x)}{h}$，先展开分子。',
    answer: '分子是 $(x+h)^2-x^2=2xh+h^2$。约掉 $h$ 后得到 $2x+h$，当 $h$ 靠近 $0$ 时就是 $2x$。',
  },
  'math.calc-up.s09': {
    aliases: /原函数|不定积分/u,
    idea: '找原函数像把求导倒过来做。先想哪一个式子求导会变成手里的式子，再求导检查一遍。',
    question: '什么式子求导后等于 $2x$？你能想出两种吗？',
    answer: '$x^2$ 和 $x^2+3$ 都可以，因为常数求导等于 $0$。写成 $x^2+C$ 就包含了所有常数。',
  },
  'math.calc-up.s10': {
    aliases: /定积分/u,
    idea: '先用一排窄长方形铺在曲线和横轴之间。定积分就是把每条的贡献加起来，再把每条越分越窄。',
    question: '高度一直是 $2$，从 $x=1$ 到 $x=4$。这块长方形的面积是多少？',
    answer: '$6$。宽 $4-1=3$，高 $2$，所以 $3\\times 2=6$。',
  },
  'math.linear.s01': {
    aliases: /行列式/u,
    idea: '先把行列式看成一张要按规则算分的方表。两行两列时，先乘左上和右下，再减去另一条对角线的乘积。',
    question: '第一行是 $2,1$，第二行是 $3,4$。算这个二阶行列式。', answer: '$2\\times4-1\\times3=5$。',
  },
  'math.prob.s01': {
    aliases: /条件概率|贝叶斯|全概率/u,
    idea: '已知一条消息，就先把不合消息的情况排除，再在留下来的范围里数。条件概率的分母是缩小后的范围。',
    question: '袋里有三个红球，只有一个红球上写了星星。已知摸到的是红球，摸到星星的概率是多少？',
    answer: '$\\frac13$。现在只在三个红球里数。',
  },
  'en.grammar.s01': {
    aliases: /词性|形容词|副词/u,
    idea: '先看单词在句子里是什么工作。说“谁”或“什么”的词可以是名词，说“做了什么”的词是动词。',
    question: '在 `The birds sing loudly.` 里，交代动作的是哪个词？', answer: '`sing`（唱）。`loudly` 补充说明唱得怎样。',
  },
  'en.grammar.s02': {
    aliases: /主干|谓语|五种骨架|长难句/u,
    idea: '把长句当成一棵树。先留下树干，也就是“谁＋做什么”，再把时间、地点和描述的枝叶接回去。',
    question: '在 `The books on the shelf are new.` 中，先说的是谁？它们怎样？', answer: '`The books` 是主语，`are new` 说它们是新的。',
  },
  'en.vocab.s03': {
    aliases: /熟词生义|词义|单词/u,
    idea: '一个词可以有几份工作。先看身边的词在说什么，再选放进去能把整句读顺的意思。',
    question: '在 `She runs a small shop.` 里，`runs` 说的是跑步还是经营？', answer: '经营。这里接的是 `a small shop`，不是跑步的地点。',
  },
  'en.reading.s01': {
    aliases: /阅读定位|找到证据/u,
    idea: '做阅读像找快递，你得先拿到一个容易查的地址。先圈题干的时间、名字或特别的词，找到原句后再核对谁做了什么。',
    question: '原文是 `The library opens at nine on Saturday.`。题目问周六几点开门，哪个词帮你定位？',
    answer: '先找 `Saturday`，同一句里的 `at nine` 回答了时间。',
  },
  'en.translation.s02': {
    aliases: /翻译|直译|顺译/u,
    idea: '先把句子里谁做什么搬成一句短中文，再加上时间、地点和修饰，最后按中国人说话的顺序调整。',
    question: '先译主干 `The rain stopped after lunch.`，再补上时间。', answer: '雨停了，时间在午饭后。顺起来就是“午饭后，雨停了”。',
  },
};

function subjectOf(context: TutorContext): Subject {
  return tutorContextSubject(context) ?? 'math';
}

const startingLesson = { math: 'math.hs.s01', english: 'en.grammar.s02', cs: 'cs.pre.pre04' } satisfies Record<Subject, string>;
const foundations: Record<string, string> = {
  'math.calc-up': 'math.hs.s01',
  'math.calc-up.s01': 'math.hs.s02',
  'math.calc-up.s02': 'math.hs.s03',
  'math.calc-up.s06': 'math.hs.s10',
  'math.calc-up.s07': 'math.hs.s10',
  'math.calc-up.s08': 'math.hs.s10',
  'math.calc-down': 'math.hs.s08',
  'math.linear': 'math.hs.s09',
  'math.prob': 'math.hs.s11',
  'en.vocab': 'en.vocab.s03',
  'en.reading': 'en.grammar.s02',
  'en.grammar': 'en.grammar.s01',
  'cs.ds': 'cs.pre.pre04',
  'cs.co': 'cs.pre.pre07',
  'cs.co.co02': 'cs.pre.pre08',
  'cs.os': 'cs.os.os10',
  'cs.os.os09': 'cs.os.os05',
  'cs.net': 'cs.net.net07',
  'cs.cross': 'cs.os.os10',
};

function prerequisite(id: string | undefined, subject: Subject) {
  if ((id?.startsWith('math.hs.') || id?.startsWith('cs.pre.')) && examples[id]) return id;
  const doc = id?.split('.').slice(0, 2).join('.');
  return (id && foundations[id]) || (doc && foundations[doc]) || startingLesson[subject];
}

function relatedLesson(index: StudyIndex, context: TutorContext) {
  const active = context.activeLesson;
  if (active) return index.lessons.find(entry => entry.id === active.id && entry.doc === active.doc);
  const question = context.activeQuestion;
  const meta = questionIndex(index).get(question?.id ?? '');
  const targets = question?.remediate ?? meta?.question.remediate ?? [];
  return targets.map(id => index.lessons.find(entry => entry.id === id)).find(Boolean);
}

function walkThrough(parts: string[], limit = 220) {
  return [...new Set(parts.map(part => excerpt(part.replace(/^(?:第[一二三四五六七八九\d]+步[，、：:]|\d+[.、]\s*)/u, ''), limit)).filter(Boolean))]
    .slice(0, 3).map((part, step) => `${step + 1}. ${part}`).join('\n');
}

function explainLesson(index: StudyIndex, progress: Progress, context: TutorContext, lesson: LessonLink, prompt: string) {
  const active = context.activeLesson?.id === lesson.id ? context.activeLesson :
    context.retrievedLesson?.id === lesson.id ? context.retrievedLesson : undefined;
  const top = context.retrieved?.find(chunk => chunk.id === lesson.id);
  const tailored = lesson.id === 'math.hs.s04' && /二倍角|倍角|sin\s*\(?2|cos\s*\(?2/iu.test(prompt)
    ? '把 $2x$ 看成 $x+x$，放进两角和公式。两项一样，就得到 $\\sin(2x)=2\\sin x\\cos x$。余弦则是 $\\cos(2x)=\\cos^2x-\\sin^2x$。\n\n算题时先看手上知道什么。如果只知道 $\\sin x$，可以用 $\\cos^2x=1-\\sin^2x$，把余弦二倍角改成 $1-2\\sin^2x$。'
    : lesson.id === 'en.grammar.s06' && /定语从句|relative\s+clause|从句.*怎么切/iu.test(prompt)
      ? '先圈出被修饰的名词，再把跟在它后面的从句括起来。比如 `I kept the note [that she wrote]`。先读主干 `I kept the note`，再问 `she wrote` 缺什么。她写的是前面的 `the note`，所以括号里整块都在说明是哪张纸条。'
      : '';
  const example = examples[lesson.id];
  const brief = materialExcerpt(active?.brief);
  const parts = materialParts(active?.steps);
  const headings = parts.filter(part => /^第\d+步[，、：:]/u.test(part));
  const steps = walkThrough(headings.length > 1 ? headings : parts);
  const worked = materialParts(active?.example);
  const sample = excerpt(worked.find(part => part.length > 35 && !part.endsWith('如下。')) ?? worked[0] ?? '', 220);
  const reply = [
    `### ${lesson.title}`,
    tailored || (example?.idea ?? (brief || top?.excerpt)),
    !tailored && example ? `**拿个小题试一下**  ${example.question}\n\n**做完再核对**  ${example.answer}` : '',
    !tailored && steps ? `**照着做一遍**\n\n${steps}` : '',
    !tailored && !example && sample ? `**看课里的一个例子**  ${sample}` : '',
    !tailored && !example && !brief && !top?.excerpt && !steps ? '打开这一节，先读「一句话是什么」，再拿例题对照「解题步骤」。你可以回到这节让我跟着例题讲。' : '',
  ].filter(Boolean).join('\n\n');
  return { reply, links: links(lectureLink(index, lesson.id), practiceLink(index, tutorSubjectFromId(lesson.id) ?? subjectOf(context), progress, lesson)) };
}

function explainQuestion(index: StudyIndex, progress: Progress, context: TutorContext, question: TutorQuestion) {
  const lesson = relatedLesson(index, context);
  const givenParts = materialParts(question.prompt).filter(part => !/^[★☆\s]*【[^】]*】\s*$/u.test(part));
  const prompt = excerpt(givenParts.join(' '), 180);
  const answer = materialExcerpt(question.answer, 240);
  const worked = question.steps?.length ? question.steps.flatMap(materialParts)
    : materialParts(question.work ?? question.reason ?? question.review);
  const nextStep = materialExcerpt(question.hint);
  const pitfall = materialExcerpt(question.loss || question.pitfall);
  const choice = question.subject === 'english' || question.id.startsWith('en.')
    ? ['圈出题目问的是哪个人、哪个词或哪个时间。', '回原文找包含它的句子，划出“谁做什么”。', '逐个拿选项对照刚划下的句子。']
    : subjectOf(context) === 'cs'
      ? ['先写出题目给的初始状态，比如队列下标、页框或窗口大小。', '按题目的顺序一次只处理一个操作，写下一行新状态。', '回到题目要的那个量，核对单位和边界。']
      : ['先圈清楚题目最后要你求的量。', '把条件里的范围、等号和已知量抄到同一处。', '拿回补讲义的例题对比，只写出第一行变形。'];
  const steps = walkThrough(worked.length ? worked : nextStep ? [nextStep, ...choice.slice(1)] : choice);
  const userAnswer = question.userAnswer?.trim().replace(/\s+/gu, ' ').slice(0, 160);

  return {
    reply: [
      `我们一起走一遍**${question.label}**${lesson ? `，它连着《${lesson.title}》` : ''}。`,
      prompt ? `**先读题**  ${prompt}` : '',
      question.userAnswer !== undefined ? `**你的作答**  ${userAnswer ? `「${userAnswer}」` : '暂时空着。'}` : '',
      `**从这里下手**\n\n${steps}`,
      nextStep && worked.length && !worked.some(part => part.includes(nextStep)) ? `**起手提示**  ${nextStep}` : '',
      answer ? `**对一下参考答案**  ${answer}` : '',
      pitfall ? `**重做时留意这里**  ${pitfall}` : '',
    ].filter(Boolean).join('\n\n'),
    links: links(lectureLink(index, lesson?.id, '回讲义补这一步'), retryLink(index, question.owner, question.id)
      ?? practiceLink(index, subjectOf(context), progress, lesson)),
  };
}

function foundationReply(index: StudyIndex, progress: Progress, context: TutorContext, lesson: LessonLink | undefined) {
  const subject = tutorSubjectFromId(lesson?.id) ?? subjectOf(context);
  const baseId = prerequisite(lesson?.id, subject);
  const target = index.lessons.find(entry => entry.id === baseId);
  const readGraph = lesson?.id === 'math.calc-up.s02' ? {
    idea: '先练读函数图像。横着走到一个 $x$，再竖着找对应的高度 $y$。从路口左边或右边走，看的都是这一步。',
    question: '在 $y=x^2$ 上，$x=-1$ 和 $x=1$ 各对应多高？',
    answer: '都是 $1$。左边的 $(-1)^2$ 和右边的 $1^2$ 结果相同。',
  } : undefined;
  const example = readGraph || examples[baseId];
  const leading = `先补${target?.id === lesson?.id ? '这一节的' : lesson ? `《${lesson.title}》用到的` : '一小块'}基础${target ? ` · **${target.title}**` : ''}。`;
  return {
    reply: [leading, example.idea, `**试一下**  ${example.question}`, `**做完再核对**  ${example.answer}`].filter(Boolean).join('\n\n'),
    links: links(lectureLink(index, target?.id, subject === 'cs' ? '补前置知识' : '补高中基础'),
      practiceLink(index, subject, progress, target, context.activeQuestion?.id) ?? practiceLink(index, subject, progress)),
  };
}

function scoreLine(exam: TutorExamSummary) {
  const total = exam.max2 ? ` / ${exam.max2 / 2}` : '';
  return `${exam.title}已核对 **${exam.score2 / 2}${total} 分**${exam.pending ? `，还有 ${exam.pending} 题待自评` : ''}。`;
}

function checkWeaknesses(index: StudyIndex, progress: Progress, context: TutorContext) {
  const summary = context.weakSummary;
  const { mistakeCount, dueMistakes, reviewDueCount, topReasons, weakTopics, recentExam } = summary;
  const firstTopic = weakTopics[0];
  const subject = tutorSubjectFromId(firstTopic?.owner) ?? subjectOf(context);
  const firstLesson = lectureLink(index, firstTopic?.lessonId ?? startingLesson[subject], '1. 先补这节讲义')
    ?? { href: '#/lectures', label: '1. 打开讲义馆' };
  const firstRetry = (firstTopic && retryLink(index, firstTopic.owner, firstTopic.questionId))
    ?? practiceLink(index, subject, progress) ?? { href: '#/practice', label: '打开刷题室' };
  const pickReason = topReasons.filter(({ reason }) => reason !== '未标错因').slice(0, 3);
  const noMistakes = mistakeCount === 0;

  return {
    reply: [
      noMistakes ? '**错题本还是空的。**' : `**错题本里有 ${mistakeCount} 道**，其中 ${dueMistakes} 道到了复做日期。`,
      recentExam ? `**最近模考**  ${scoreLine(recentExam)}` : '',
      reviewDueCount ? `还有 ${reviewDueCount} 张词卡到了复习日期。` : '',
      topReasons.length ? `**错因分布**  ${topReasons.slice(0, 10).map(({ reason, count }) => `${reason} ${count} 道`).join('、')}。一道题可以记多个错因。` : '',
      pickReason.length ? `**先处理这些卡点**\n\n${pickReason.map(({ reason }, position) =>
        `${position + 1}. **${reason}**。${Object.hasOwn(reasonAdvice, reason) ? reasonAdvice[reason] : reasonAdvice.未标错因}`).join('\n')}` : '',
      weakTopics.length ? `**先回看的知识点**  ${weakTopics.map(topic => `${topic.title}（${topic.count} 道）`).join('、')}。` : '',
      '**三步安排**\n\n' + [
        `1. 花五分钟看${firstTopic ? `《${firstTopic.title}》` : '一节基础讲义'}，说出例题第一步在做什么。`,
        `2. ${noMistakes && !firstTopic ? '独立做一道入门题，先写一步，再看解析。' : '盖住解析，重做一题。停住时留下当时写的那一行。'}`,
        '3. 回错题本写下一处卡点，过一天再重做。',
      ].join('\n'),
    ].filter(Boolean).join('\n\n'),
    links: links(firstLesson, { ...firstRetry, label: `2. ${firstRetry.label}` }, { ...mistakesLink, label: `3. ${mistakesLink.label}` }),
  };
}

function reviewExam(index: StudyIndex, progress: Progress, context: TutorContext): TutorReply {
  const exam = context.examAttemptId ? context.examSummary ?? summarizeTutorExam(index, progress, context.examAttemptId)
    : context.weakSummary.recentExam;

  if (!exam) return { reply: '目前没有可复盘的交卷记录。做完模考后再回来，我会按实际丢分最多的知识点排顺序。' };
  const priorities = exam.weakTopics.map((topic, position) =>
    `${position + 1}. **${topic.title}**，${topic.count} 道题合计丢了 ${topic.lost2 / 2} 分。`);
  const first = exam.weakTopics[0];
  return {
    reply: [
      scoreLine(exam),
      priorities.length ? `**先看这几处失分**\n\n${priorities.join('\n')}` : '目前核对过的题里没有失分。',
      first ? '先回看第一项的例题，再盖住答案重做。重做后记下你第一处没想顺的地方。' : '',
      exam.pending ? '先在报告页把待自评的题对一下，那里保存分数后我就能把这几题也排进去。' : '',
    ].filter(Boolean).join('\n\n'),
    links: links(...exam.weakTopics.map((topic) => lectureLink(index, topic.lessonId, '补课')), first && retryLink(index, first.owner, first.questionId), mistakesLink),
  };
}

function namedLesson(index: StudyIndex, text: string) {
  const exact = index.lessons.filter(lesson => text.includes(lesson.title)).sort((a, b) => b.title.length - a.title.length)[0];
  if (exact) return exact;
  const csMatch = bestCsTutorConcept(text);
  const mostSpecific = index.lessons.map(lesson => {
    const shortTitle = lesson.title.replace(/^第\s*\d+\s*[章句]\s*/u, '').split(/[：:、，]|与/u)[0];
    const titleMatch = shortTitle.length >= 3 && text.includes(shortTitle) ? shortTitle.length : 0;
    const aliasMatch = examples[lesson.id]?.aliases?.exec(text)?.[0].length ?? 0;
    return { lesson, length: Math.max(titleMatch, aliasMatch) };
  }).filter(match => match.length > 0).sort((a, b) => b.length - a.length);
  if (csMatch && csMatch.length > (mostSpecific[0]?.length ?? 0)) {
    return index.lessons.find(lesson => lesson.id === csMatch.lessonId) ?? mostSpecific[0]?.lesson;
  }
  return mostSpecific[0]?.lesson;
}

const isExamReview = (text: string) => text === TUTOR_PROMPTS.exam || /复盘.*(失分|模考|试卷|这次)|(模考|试卷).*复盘/u.test(text);
const isWeakReview = (text: string) => text === TUTOR_PROMPTS.weaknesses || /错难点|薄弱|错题(本|与)|梳理.*错|全部错/u.test(text);

export function isStudySummaryRequest(text: string) {
  return !isTutorQuizRequest(text) && (isExamReview(text) || isWeakReview(text));
}

function explainSource(source: TutorRetrievedChunk): TutorReply {
  const nextStep = {
    formula: '先对照式子里的条件，再把已知量代进去。',
    template: '拿一个最小的输入手推一遍。每执行一步，写下数组下标或指针现在指向哪里。',
    word: '把教材里的搭配和这个词一起读一遍，记住它在句子里怎么用。',
    root: '先记词根的基本意思，再看它加上前后缀后怎么变。',
    sense: '把里面的意思放回例句读一遍，看看整句话能不能讲通。',
    sentence: '先圈主句的谓语，再把跟着名词走的修饰用括号框起来。',
    practice: '先圈出题目最后让你求什么，再把题目给的条件另列一行。',
    lesson: '先用自己的话说一遍，再对照讲义的例题走第一步。',
  }[source.kind];
  const excerpt = source.kind === 'template' ? '\`\`\`c\n' + source.excerpt + '\n\`\`\`' : source.excerpt;
  return { reply: [`我们先看教材里的「${source.title}」。`, excerpt, nextStep].filter(Boolean).join('\n\n') };
}

function remindMemory(result: TutorReply, context: TutorContext, prompt: string) {
  const focus = context.memoryFocus?.topic ?? context.activeLesson?.title;
  const past = context.learnerMemory?.find(entry => entry.note && (entry.topic === focus || prompt.includes(entry.topic)));
  return past ? { ...result, reply: `${result.reply}\n\n你之前在「${past.topic}」记过「${past.note}」。这次做到那一步，先停一下核对。` } : result;
}

export function offlineTutor(text: string, index: StudyIndex, progress: Progress, context: TutorContext,
  quizOptions?: Parameters<typeof buildOfflineQuiz>[3]): TutorReply {
  if (context.examLocked) return { reply: '模考中已锁定。交卷后我可以带你复盘。' };
  const prompt = text.trim();
  const lesson = relatedLesson(index, context);
  const primary = context.retrieved?.[0];
  const retrieved = primary?.kind === 'lesson' ? index.lessons.find(entry => entry.id === primary.id) : undefined;
  const target = retrieved ?? namedLesson(index, prompt) ?? lesson;
  const question = context.activeQuestion;
  const withMemory = (reply: TutorReply) => remindMemory(reply, context, prompt);

  if (quizOptions || isTutorQuizRequest(prompt)) {
    const quiz = buildOfflineQuiz(context, index, context.learnerMemory ?? [], {
      question: prompt, retrieved: context.retrieved, ...quizOptions,
    });
    if (quiz) return withMemory({ reply: quiz.subject === 'cs'
      ? `做一道${quiz.difficulty === 'standard' ? '进阶' : '热身'}题，练「${quiz.topic}」。做完再核对。`
      : `先做一题热身${target ? `，练《${target.title}》里的小步骤` : ''}。做完再核对。`,
      quiz, links: context.retrieved?.length ? [] : links(lectureLink(index, target?.id, '看同类例题')) });
  }
  if (isExamReview(prompt)) return reviewExam(index, progress, context);
  if (isWeakReview(prompt)) return checkWeaknesses(index, progress, context);
  if (prompt === TUTOR_PROMPTS.foundation || /前置|高中.*基础|补.*基础/u.test(prompt)) return withMemory(foundationReply(index, progress, context, target));
  if (question && (/这题|这一步/u.test(prompt) || (target === lesson && (!primary || primary.kind === 'lesson')))) {
    return withMemory(explainQuestion(index, progress, context, question));
  }
  if (primary && primary.kind !== 'lesson' && ![TUTOR_PROMPTS.explain, TUTOR_PROMPTS.steps].some(value => value === prompt)) {
    return withMemory(explainSource(primary));
  }
  if (target) return withMemory(explainLesson(index, progress, context, target, prompt));
  return {
    reply: '你可以打开正在读的讲义或正在做的题，再点问老师。我会跟着那一节或那道题讲。想马上开始的话，先做一道入门题，卡住时记住卡的是哪一步。',
    links: links(lectureLink(index, startingLesson[subjectOf(context)]), practiceLink(index, subjectOf(context), progress), mistakesLink),
  };
}

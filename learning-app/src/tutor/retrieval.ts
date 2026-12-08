import type { Scope } from '../types/index.ts';
import { csTutorConcepts } from './cs-concepts.ts';
import type { TutorContext } from './types.ts';

export interface TutorRetrievedChunk {
  id: string;
  kind: 'lesson' | 'formula' | 'template' | 'word' | 'root' | 'sense' | 'sentence' | 'practice';
  scope: Scope;
  title: string;
  subtitle: string;
  href: string;
  terms: string[];
  excerpt: string;
}

export interface TutorSearchIndex {
  version: 1;
  entries: TutorRetrievedChunk[];
}

// These terms connect a common way of asking to the terminology in the original
// lesson. The lesson IDs also cover headings written in everyday language.
const concepts: { terms: readonly string[]; lessons: readonly string[] }[] = [
  { terms: ['因式分解', '提公因式', '平方差', '完全平方', 'factorization'], lessons: ['math.hs.s01'] },
  { terms: ['裂项', '通分', '部分分式', '分式分解', 'partial fractions', '因式分解'], lessons: ['math.hs.s02'] },
  { terms: ['二倍角', '倍角', '诱导公式', '三角变形', '三角恒等式', '三角函数', '三角', '和差化积', '和角', '辅助角', 'double angle', 'sin2x', 'cos2x', '奇变偶不变', '正余弦互换'], lessons: ['math.hs.s04'] },
  { terms: ['反三角函数', '反正弦', '反余弦', '反正切', 'arcsin', 'arccos', 'arctan'], lessons: ['math.hs.s05'] },
  { terms: ['等差数列', '等比数列', '错位相减', '数列求和'], lessons: ['math.hs.s06'] },
  { terms: ['左右极限', '左极限', '右极限', '单侧极限', '间断点', 'one-sided limit'], lessons: ['math.calc-up.s02'] },
  { terms: ['洛必达', '罗必达', "l'hopital", '未定式', '等价无穷小', '极限'], lessons: ['math.calc-up.s04'] },
  { terms: ['泰勒', '麦克劳林', 'taylor', '相消', '等价无穷小'], lessons: ['math.calc-up.s05'] },
  { terms: ['求导', '链式法则', '复合求导', 'derivative'], lessons: ['math.calc-up.s06'] },
  { terms: ['拉格朗日', '拉格朗日定理', '拉格朗日中值定理', '中值定理', 'mean value theorem', '罗尔定理', '柯西中值定理', '闭区间连续', '开区间可导'], lessons: ['math.calc-up.s08'] },
  { terms: ['不定积分', '积分换元', '分部积分', '凑微分', '反向求导', 'integration by parts'], lessons: ['math.calc-up.s09'] },
  { terms: ['定积分', '上下限', '牛顿莱布尼茨', '区间再现', 'definite integral'], lessons: ['math.calc-up.s10'] },
  { terms: ['拉格朗日乘子', '约束极值', '条件极值', 'lagrange multipliers'], lessons: ['math.calc-down.s03'] },
  { terms: ['穿线', '换序', '换次序', '积分次序', '二重积分', 'double integral'], lessons: ['math.calc-down.s04'] },
  { terms: ['极坐标', '面积元', '雅可比', 'polar coordinates'], lessons: ['math.calc-down.s05'] },
  { terms: ['正项级数', '交错级数', '判敛', 'alternating series'], lessons: ['math.calc-down.s06'] },
  { terms: ['幂级数', '收敛半径', '收敛域', 'power series'], lessons: ['math.calc-down.s07'] },
  { terms: ['傅里叶级数', '正弦级数', '余弦级数', 'fourier series'], lessons: ['math.calc-down.s08'] },
  { terms: ['初等行变换', '矩阵的秩', '主元', '矩阵消元', 'rank'], lessons: ['math.linear.s03'] },
  { terms: ['特征值', '特征向量', '对角化', 'eigenvalue', 'eigenvector', 'diagonalization'], lessons: ['math.linear.s06'] },
  { terms: ['二次型', '正定', '正交化', '配方法', 'quadratic form'], lessons: ['math.linear.s07'] },
  { terms: ['贝叶斯', '贝耶斯', '条件概率', '全概率', '反推来源', 'bayes', 'bayesian', 'conditional probability'], lessons: ['math.prob.s01'] },
  { terms: ['联合密度', '边缘密度', '条件密度', '联合分布', '独立性', 'joint density', 'marginal density'], lessons: ['math.prob.s04'] },
  { terms: ['期望', '方差', '协方差', '相关系数', 'expectation', 'variance', 'covariance'], lessons: ['math.prob.s05'] },
  { terms: ['五大句型', '句子主干', '主谓宾', '主谓', '主系表', '五种骨架', 'sentence patterns'], lessons: ['en.grammar.s02'] },
  { terms: ['九大时态', '时态九格', '英语时态', '过去完成', 'tense'], lessons: ['en.grammar.s03'] },
  { terms: ['非谓语', '不定式', '现在分词', '过去分词', '动名词', 'non-finite', 'participle', 'infinitive'], lessons: ['en.grammar.s05'] },
  { terms: ['定语从句', '关系从句', '关系代词', '先行词', 'relative clause', 'relative pronoun', 'attribute clause'], lessons: ['en.grammar.s06'] },
  { terms: ['宾语从句', '主语从句', '表语从句', '同位语从句', '名词性从句', '状语从句', '俄罗斯套娃', 'noun clause'], lessons: ['en.grammar.s06'] },
  { terms: ['倒装', 'inversion', 'only then', 'only after'], lessons: ['en.grammar.s07'] },
  { terms: ['虚拟语气', '虚拟条件', '反事实', 'subjunctive', 'counterfactual'], lessons: ['en.grammar.s07'] },
  { terms: ['长难句', '切豆腐', '拆句', '切句', '拆主干', '先找谓语', 'long sentences'], lessons: ['en.sentences.s01'] },
  { terms: ['词根词缀', '词根', '前缀', '后缀', 'prefix', 'suffix'], lessons: ['en.vocab.s02'] },
  { terms: ['熟词僻义', '熟词生义', '一词多义', '词义猜测', 'polysemy'], lessons: ['en.vocab.s03', 'en.reading.s05'] },
  ...csTutorConcepts,
];

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[−–]/gu, '-').replace(/[’‘]/gu, "'")
    .replace(/[óô]/gu, 'o').replace(/\s+/gu, ' ').trim();
}

function containsTerm(text: string, term: string) {
  let position = text.indexOf(term);
  while (position >= 0) {
    const startsWord = !/^[a-z\d]/u.test(term) || !/[a-z\d]/u.test(text[position - 1] ?? '');
    const endsWord = !/[a-z\d]$/u.test(term) || !/[a-z\d]/u.test(text[position + term.length] ?? '');
    if (startsWord && endsWord) return true;
    position = text.indexOf(term, position + 1);
  }
  return false;
}

export function bestCsTutorConcept(query: string) {
  const text = normalize(query);
  let best: { lessonId: string; length: number } | undefined;
  for (const concept of csTutorConcepts) {
    for (const term of concept.terms) {
      if (term.length > (best?.length ?? 0) && containsTerm(text, term)) {
        best = { lessonId: concept.lessons[0], length: term.length };
      }
    }
  }
  return best;
}

// The compiler keeps a small set of exact phrases, including some that occur
// beyond the displayed excerpt. The browser derives bigrams from the text.
export function tutorIndexTerms(id: string, text: string, aliases: readonly string[] = []): string[] {
  const normalized = normalize(text);
  const pinned = concepts.filter(concept => concept.lessons.includes(id)).flatMap(concept => concept.terms);
  const observed = concepts.flatMap(concept => concept.terms.filter(term => containsTerm(normalized, term)));
  return [...new Set([...aliases.map(normalize), ...pinned, ...observed])].filter(Boolean).slice(0, 24);
}

const stopTokens = new Set([
  '怎么', '怎样', '如何', '什么', '是什', '这个', '一下', '请问', '给我', '公式', '定理',
  '能不', '不能', '能否', '我是', '教我', '帮我', '不会', '不懂', '我不', '考研',
  '一道', '简单', '热身', '身题', '道更', '更简', '单的',
  'the', 'an', 'as', 'of', 'to', 'is', 'are', 'in', 'for', 'with', 'what', 'how', 'does', 'can', 'you',
  'please', 'explain', 'about',
]);

function tokens(text: string): string[] {
  const result: string[] = [];
  for (const [word] of text.matchAll(/\p{Script=Han}+|[a-z][a-z\d]*(?:['-][a-z\d]+)*|\d+(?:\.\d+)?/gu)) {
    if (/^\p{Script=Han}/u.test(word)) {
      const characters = [...word];
      for (let i = 0; i + 1 < characters.length; i += 1) {
        result.push(characters[i] + characters[i + 1]);
      }
    } else if (word.length > 1) {
      result.push(word);
    }
  }
  return result.filter(token => !stopTokens.has(token));
}

function frequencies(words: string[]) {
  const counts = new Map<string, number>();
  for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
  return counts;
}

const formulaSymbols: Record<string, string> = {
  π: 'pi', θ: 'theta', λ: 'lambda', '∞': 'infty', '∫': 'int', '∑': 'sum',
  '√': 'sqrt', '≤': 'le', '≥': 'ge', '×': '*', '÷': '/',
};

function formulaKey(text: string) {
  return normalize(text)
    .replace(/[πθλ∞∫∑√≤≥×÷]/gu, char => formulaSymbols[char])
    .replace(/\\(?:left|right|displaystyle|quad|qquad|[,; !])/gu, '')
    .replace(/\\(?:dfrac|tfrac)/gu, 'frac')
    .replace(/\\(?:cdot|times)/gu, '*')
    .replace(/[\\{}()\s$*]/gu, '');
}

export function formulaKeys(text: string) {
  return [...text.matchAll(/\$((?:\\.|[^$\\])+)\$/gu)].map(match => formulaKey(match[1]));
}

function queryFormulas(text: string) {
  const explicit = formulaKeys(text);
  const bare = [...text.matchAll(/[\da-zθπλ∞∫∑√≤≥×÷\\][\da-zθπλ∞∫∑√≤≥×÷\\{}()_+*/^=,.' -]*/gu)]
    .map(match => match[0])
    .filter(value => /[\\^_=∫∑√≤≥×÷]|\d\s*\/[+\-\d]|\b(?:sin|cos|tan|ln|sqrt)(?:\s|\(|\d)/u.test(value))
    .map(formulaKey);
  return [...new Set([...explicit, ...bare])].filter(key => key.length >= 3 && key.length <= 128);
}

type FeatureKind = 'token' | 'phrase' | 'formula';
type Feature = { kind: FeatureKind; text: string; weight: number };

function queryFeatures(text: string) {
  const features = new Map<string, Feature>();
  function add(kind: FeatureKind, term: string, weight: number) {
    const key = kind + '/' + term;
    if (weight > (features.get(key)?.weight ?? 0)) features.set(key, { kind, text: term, weight });
  }
  for (const token of tokens(text)) add('token', token, 1);
  for (const formula of queryFormulas(text)) add('formula', formula, 5);
  if (/^[a-z][a-z' -]{1,60}$/u.test(text) && text.split(/\s+/u).length <= 4) add('phrase', text, 3.5);
  const matching = [...new Set(concepts.flatMap(concept => concept.terms.filter(term => containsTerm(text, term))))];
  const specific = matching.filter(term => !matching.some(other => other.length > term.length && containsTerm(other, term)));
  for (const concept of concepts) {
    if (!concept.terms.some(term => specific.includes(term))) continue;
    for (const term of concept.terms) {
      if (specific.includes(term)) {
        const weight = term.length === 2 && /\p{Script=Han}/u.test(term) ? 3.1 : 5.4;
        add('phrase', term, weight);
      } else {
        add('phrase', term, 0.25);
      }
    }
  }
  return [...features.values()];
}

type PreparedChunk = {
  chunk: TutorRetrievedChunk;
  title: string;
  titleTokens: Map<string, number>;
  body: string;
  bodyTokens: Map<string, number>;
  termTokens: Set<string>;
  terms: Set<string>;
  formulas: string[];
  length: number;
};

const compiled = new WeakMap<TutorSearchIndex, { documents: PreparedChunk[]; averageLength: number }>();

function prepare(index: TutorSearchIndex) {
  const previous = compiled.get(index);
  if (previous) return previous;
  const documents = index.entries.map((chunk): PreparedChunk => {
    const title = normalize(chunk.title);
    const body = normalize(chunk.excerpt);
    const bodyTokens = tokens(body);
    const terms = chunk.terms.map(normalize);
    return {
      chunk, title, body, titleTokens: frequencies(tokens(title)), bodyTokens: frequencies(bodyTokens),
      termTokens: new Set(terms.flatMap(tokens)), terms: new Set(terms),
      formulas: formulaKeys(title + ' ' + body), length: bodyTokens.length,
    };
  });
  const result = { documents, averageLength: documents.reduce((sum, row) => sum + row.length, 0) / documents.length || 1 };
  compiled.set(index, result);
  return result;
}

function frequency(feature: Feature, row: PreparedChunk) {
  const { kind, text } = feature;
  if (kind === 'formula') return row.formulas.some(formula => formula === text || text.length >= 4 && formula.includes(text)) ? 7 : 0;
  if (kind === 'phrase') {
    return (row.title === text ? 12 : containsTerm(row.title, text) ? 7 : 0)
      + (row.terms.has(text) ? 3.5 : 0) + (containsTerm(row.body, text) ? 1.8 : 0);
  }
  return (row.titleTokens.get(text) ?? 0) * 4.8 + (row.termTokens.has(text) ? 1.2 : 0) + (row.bodyTokens.get(text) ?? 0);
}

function scopeWeight(scope: Scope, track: TutorContext['track'], query: string) {
  if (scope === '301' && track.math === '302') {
    const explicit = /数一|301|概率|贝[叶耶]斯|级数|联合密度|边缘密度|条件密度|方差|期望|正态分布|最大似然|随机变量|\b(?:bayes(?:ian)?|probability|series|density|variance|distribution|covariance)\b/u;
    return explicit.test(query) ? 0.97 : 0;
  }
  if (scope === '302' && track.math === '301') return /数二|302/u.test(query) ? 0.97 : 0.5;
  if (scope === '201' && track.english === '204') return /英一|201/u.test(query) ? 0.97 : 0.42;
  if (scope === '204' && track.english === '201') return /英二|204/u.test(query) ? 0.97 : 0.42;
  return 1;
}

export function retrieveTutorChunks(query: string, index: TutorSearchIndex,
  context: Pick<TutorContext, 'track' | 'examLocked'>): TutorRetrievedChunk[] {
  if (context.examLocked || !index.entries.length) return [];
  const text = normalize(query.slice(0, 500));
  const features = queryFeatures(text);
  if (!features.length) return [];
  const { documents, averageLength } = prepare(index);
  const csConcept = bestCsTutorConcept(text);
  const isCsQuery = Boolean(csConcept) || /408|计算机|数据结构|操作系统|组成原理|计网/u.test(text);
  const candidates = documents.flatMap(row => {
    if (row.chunk.kind === 'practice' && !/^#\/practice\/(?:math\.l[0-3]|en\.l[0-3]|cs\.l[0-4])\//u.test(row.chunk.href)) return [];
    const scope = scopeWeight(row.chunk.scope, context.track, text);
    return scope ? [{ row, scope, score: 0 }] : [];
  });

  // BM25 term saturation and length normalization, using larger term
  // frequencies for titles so a mention in a long example has less weight.
  for (const feature of features) {
    const matches = candidates.flatMap(candidate => {
      const occurrences = frequency(feature, candidate.row);
      return occurrences ? [{ candidate, occurrences }] : [];
    });
    const idf = Math.log1p((candidates.length - matches.length + 0.5) / (matches.length + 0.5));
    for (const { candidate, occurrences } of matches) {
      const length = 1.2 * (0.72 + 0.28 * candidate.row.length / averageLength);
      candidate.score += feature.weight * idf * (occurrences * 2.2) / (occurrences + length);
    }
  }

  const scored = candidates.map(({ row, score, scope }) => ({
    chunk: row.chunk,
    score: score * scope * (row.chunk.kind === 'lesson' ? 1.2 : row.chunk.kind === 'practice' ? 0.72 : 1)
      * (row.chunk.id === csConcept?.lessonId ? 1.5 : isCsQuery && row.chunk.scope === 'cs' ? 1.15 : 1),
  })).filter(item => item.score > 0).sort((a, b) => b.score - a.score);
  return scored.filter(item => item.score >= scored[0].score * 0.2).slice(0, 3).map(item => item.chunk);
}

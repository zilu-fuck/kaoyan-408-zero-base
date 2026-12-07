import type { WorkshopSentence } from '../../visuals/english/types.ts';
import type { ArcadeGameDefinition, ArcadeTurn, ArcadeVariant } from '../types.ts';

export const englishRounds = [
  {
    title: '找谁做什么', goal: '切掉附加修饰，保住谁做什么。',
    lecture: ['12', '12', '12', '12', '2'], practice: ['12', '1', '12', '12', '12'],
  },
  {
    title: '找主句动词', goal: '把插进来的修饰切开，留住主句的动作。',
    lecture: ['13', '13', '13', '13', '12'], practice: ['1', '12', '12', '12', '134'],
  },
  {
    title: '拆嵌套和倒装', goal: '外层能切时连内层一起收走。倒装句仍要留下成对动词。',
    lecture: ['2', '1', '12', '16', '123'], practice: ['1', '12', '13', '1', '15'],
  },
  {
    title: '保住整块主语', goal: '收起外围修饰，留住担当主语的成分和主句动词。',
    lecture: ['123', '13', '14', '13', '126'], practice: ['12', '13', '1', '12', '14'],
  },
] as const;

export function englishPairsInRound(level: number) {
  return englishRounds[level - 1] ? Array.from({ length: 5 }, (_, offset) => (level - 1) * 5 + offset + 1) : [];
}

type SentenceId = `${'L' | 'P'}${number}`;

export interface EnglishRange {
  start: number;
  end: number;
}

export interface EnglishTarget {
  id: string;
  kind: 'modifier' | 'emphasis';
  ranges: readonly EnglishRange[];
  label: string;
}

type Protection = 'subject' | 'predicate' | 'retained';

interface ProtectedRange extends EnglishRange {
  kind: Protection;
  message: string;
}

export interface EnglishPiece extends EnglishRange {
  text: string;
  interactive: boolean;
  targetId?: string;
  protection?: Protection;
  message?: string;
}

export interface EnglishSentence {
  id: SentenceId;
  sentence: WorkshopSentence;
  targets: readonly EnglishTarget[];
  pieces: readonly EnglishPiece[];
  workshopHref: string;
  sourceHref: string;
  lessonId?: string;
  questionId?: string;
}

export interface EnglishState {
  pair: number;
  sentenceIndex: 0 | 1;
  cutIds: string[];
  sentenceDone: boolean;
  score: number;
  combo: number;
}

export type EnglishAction =
  | { kind: 'cut'; at: number }
  | { kind: 'restore-emphasis' }
  | { kind: 'next-sentence' };

// Target ordinals count modifier annotations only. The matching "that" is
// outside the first modifier, so an emphasis target has two exact ranges.
const emphasisThat: Partial<Record<SentenceId, EnglishRange>> = {
  L16: { start: 110, end: 114 },
  P8: { start: 78, end: 82 },
};

const retainedModifiers: Partial<Record<SentenceId, { ordinal: number; reason: string }>> = {
  L5: { ordinal: 1, reason: 'that 引出的宾语从句说明 explained 解释了什么。只切从 until 开始的时间状语。' },
  P6: { ordinal: 2, reason: 'to the tenants 说明这件事对谁更重要，比较时要保留。' },
  P8: { ordinal: 4, reason: 'into the courtyard 交代 led 把访客带到了哪里，方向要保留。' },
  P18: { ordinal: 2, reason: 'what they had taken for a second voice 在内层从句里作主语，整块留在原位。' },
};

function protectedRanges(sentence: WorkshopSentence, id: SentenceId): ProtectedRange[] {
  const { original, segments } = sentence;
  const modifiers = segments.filter(segment => segment.kind === 'modifier');
  const main = segments.filter(segment => segment.kind === 'main');
  const predicates = segments.filter(segment => segment.kind === 'predicate' && segment.label.startsWith('主句谓语'));
  const retained = retainedModifiers[id];
  const ranges: ProtectedRange[] = predicates.map(segment => ({
    ...segment,
    kind: 'predicate',
    message: /(?:助|实义)动词/u.test(segment.label)
      ? `「${original.slice(segment.start, segment.end)}」属于主句谓语。倒装时 did 和实义动词都要留下。`
      : `「${original.slice(segment.start, segment.end)}」是主句谓语。切掉它就丢了主句的动作或状态。`,
  }));

  const subjects: EnglishRange[] = main.filter(segment => (
    !segment.label.startsWith('形式主语') && /主语|被强调的主干/u.test(segment.label)
  ));
  if (id === 'P16') {
    // In this two-part comparison the existing annotations mark each clause
    // as a whole. The two subject phrases within them are still protected.
    for (const text of ['the musicians', 'they']) {
      const start = original.indexOf(text);
      subjects.push({ start, end: start + text.length });
    }
  }
  for (const range of subjects) {
    ranges.push({
      ...range,
      kind: 'subject',
      message: id === 'L1' ? '「A mark」是主句主语。切掉它就不知道什么仍然可见。'
        : `「${original.slice(range.start, range.end)}」属于主句的主语。切掉它就难以看出是谁做事或发生了变化。`,
    });
  }
  if (retained) ranges.push({ ...modifiers[retained.ordinal - 1], kind: 'retained', message: retained.reason });
  ranges.push(...modifiers.map((segment): ProtectedRange => ({
    ...segment,
    kind: 'retained',
    message: `这里的「${segment.label}」需要留在原位，读主干时仍要带上这一部分的意思。`,
  })));
  ranges.push(...main.map((segment): ProtectedRange => ({
    ...segment,
    kind: 'retained',
    message: `「${segment.label}」和主干一起表达意思，这一块要保留。`,
  })));
  return ranges;
}

function overlaps(a: EnglishRange, b: EnglishRange) {
  return a.start < b.end && b.start < a.end;
}

function buildSentence(sentence: WorkshopSentence): EnglishSentence {
  const { group, number, original, segments } = sentence;
  const id: SentenceId = `${group === 'lecture' ? 'L' : 'P'}${number}`;
  const round = englishRounds[Math.floor((number - 1) / 5)];
  const ordinals = round?.[group][(number - 1) % 5];
  if (!ordinals) throw new Error(`句子 ${id} 没有对应的关卡。`);
  const modifiers = segments.filter(segment => segment.kind === 'modifier');
  const targets = [...ordinals].map((digit): EnglishTarget => {
    const modifier = modifiers[Number(digit) - 1];
    if (!modifier) throw new Error(`句子 ${id} 缺少第 ${digit} 个修饰块。`);
    const first = { start: modifier.start, end: modifier.end };
    const that = emphasisThat[id];
    if (that && digit === '1') {
      if (original.slice(first.start, first.end) !== 'It was' || original.slice(that.start, that.end) !== 'that') {
        throw new Error(`句子 ${id} 的强调词与教材不符。`);
      }
      return { id: 'emphasis', kind: 'emphasis', ranges: [first, that], label: '强调外壳' };
    }
    return { id: `modifier-${digit}`, kind: 'modifier', ranges: [first], label: modifier.label };
  });
  const protectedSpans = protectedRanges(sentence, id);
  const cutRanges = targets.flatMap(target => target.ranges);
  if (cutRanges.some((range, offset) => (
    range.start < 0 || range.end <= range.start || range.end > original.length ||
    cutRanges.slice(0, offset).some(other => overlaps(other, range)) ||
    protectedSpans.some(other => other.kind === 'predicate' && overlaps(other, range))
  ))) throw new Error(`句子 ${id} 的切块重叠、越界或伤到主句谓语。`);

  const boundaries = new Set([0, original.length]);
  for (const range of [...cutRanges, ...protectedSpans]) {
    boundaries.add(range.start);
    boundaries.add(range.end);
  }
  for (const token of original.matchAll(/\S+|\s+/gu)) {
    boundaries.add(token.index);
    boundaries.add(token.index + token[0].length);
  }
  const positions = [...boundaries].sort((left, right) => left - right);
  const pieces = positions.slice(0, -1).map((start, index): EnglishPiece => {
    const end = positions[index + 1];
    const text = original.slice(start, end);
    const range = { start, end };
    const target = targets.find(item => item.ranges.some(span => overlaps(span, range)));
    const protection = !target ? protectedSpans.find(span => overlaps(span, range)) : undefined;
    return {
      ...range, text, interactive: /[\p{L}\p{N}]/u.test(text),
      targetId: target?.id, protection: protection?.kind, message: protection?.message,
    };
  });
  const lessonId = group === 'lecture' ? `en.sentences.s${String(number + 1).padStart(2, '0')}` : undefined;
  const questionId = group === 'practice' ? `en.l1.q${number}` : undefined;
  return {
    id, sentence, pieces, targets, lessonId, questionId,
    workshopHref: `#/workshop/sentences/${group}/${number}`,
    sourceHref: lessonId ? `#/lectures/en.sentences/${lessonId}` : `#/practice/en.l1/${questionId}`,
  };
}

export function buildEnglishSentences(sentences: readonly WorkshopSentence[]) {
  const result = sentences.map(buildSentence);
  if (result.length !== 40 || new Set(result.map(item => item.id)).size !== 40) {
    throw new Error('长难句教材必须有 20 句讲义和 20 句练习，并与关卡一一对应。');
  }
  return result;
}

function pairFor(level: number, variant?: ArcadeVariant) {
  const choices = englishPairsInRound(level);
  const pair = variant && 'pair' in variant ? variant.pair : choices[0];
  if (!choices.includes(pair)) throw new RangeError('句对超出本轮的范围。');
  return pair;
}

export function englishTargetText(item: EnglishSentence, target: EnglishTarget) {
  return target.ranges.map(({ start, end }) => item.sentence.original.slice(start, end)).join(' … ');
}

export function createEnglishGame(sentences: readonly WorkshopSentence[]) {
  const items = new Map(buildEnglishSentences(sentences).map(item => [item.id, item]));
  const sentenceFor = (state: Pick<EnglishState, 'pair' | 'sentenceIndex'>) => items.get(`${state.sentenceIndex === 0 ? 'L' : 'P'}${state.pair}`)!;
  const definition: ArcadeGameDefinition<EnglishState, EnglishAction> = {
    levels: englishRounds.map(({ title, goal }) => ({ title, goal, lectures: [], questions: [], solution: '' })),
    create(level, _seed, variant) {
      return { pair: pairFor(level, variant), sentenceIndex: 0, cutIds: [], sentenceDone: false, score: 0, combo: 0 };
    },
    canResume(level, board, variant) {
      if (!board || typeof board !== 'object') return false;
      const state = board as Partial<EnglishState>;
      const { pair, sentenceIndex, cutIds, sentenceDone, score, combo } = state;
      if (pair !== pairFor(level, variant) || (sentenceIndex !== 0 && sentenceIndex !== 1) ||
        !Array.isArray(cutIds) || typeof score !== 'number' || !Number.isSafeInteger(score) || score < 0 ||
        typeof combo !== 'number' || !Number.isSafeInteger(combo) || combo < 0) return false;
      const { targets } = sentenceFor({ pair, sentenceIndex });
      return new Set(cutIds).size === cutIds.length && cutIds.every(id => targets.some(target => target.id === id)) &&
        sentenceDone === (cutIds.length === targets.length);
    },
    recap(_level, board) {
      const item = sentenceFor(board);
      return {
        lectures: item.lessonId ? [{ id: item.lessonId }] : [], questions: item.questionId ? [item.questionId] : [],
        solution: `可收起：${item.targets.map(target => `「${englishTargetText(item, target)}」`).join('、')}。`,
        tutorPrompt: item.sentence.original,
        userAnswer: item.targets.filter(target => board.cutIds.includes(target.id)).map(target => englishTargetText(item, target)).join(' / ') || undefined,
      };
    },
    step(_level, state, action): ArcadeTurn<EnglishState> {
      const ignore = { kind: 'ignore' as const, state, message: '' };
      if (action.kind === 'next-sentence') {
        if (!state.sentenceDone || state.sentenceIndex !== 0) return ignore;
        return { kind: 'notice', state: { ...state, sentenceIndex: 1, cutIds: [], sentenceDone: false }, message: '' };
      }
      if (state.sentenceDone) return ignore;

      const item = sentenceFor(state);
      let target: EnglishTarget | undefined;
      if (action.kind === 'restore-emphasis') {
        target = item.targets.find(entry => entry.kind === 'emphasis');
      } else {
        const piece = item.pieces.find(part => part.start <= action.at && action.at < part.end);
        if (!piece?.interactive) return ignore;
        target = item.targets.find(entry => entry.id === piece.targetId);
        if (target?.kind === 'emphasis') {
          if (state.cutIds.includes(target.id)) return ignore;
          return { kind: 'notice', state, message: '用「还原强调」一起收起 It was 和对应的 that，留下主句谓语。' };
        }
        if (!target) {
          if (piece.protection === 'subject' || piece.protection === 'predicate') {
            return { kind: 'mistake', state: { ...state, combo: 0 }, message: piece.message! };
          }
          return { kind: 'notice', state, message: piece.message ?? '这一处和主干一起读，留在原位。' };
        }
      }
      if (!target || state.cutIds.includes(target.id)) return ignore;

      const cutIds = [...state.cutIds, target.id];
      const sentenceDone = cutIds.length === item.targets.length;
      const combo = state.combo + 1;
      const points = 10 * combo;
      return {
        state: { ...state, cutIds, sentenceDone, combo, score: state.score + points },
        kind: sentenceDone && state.sentenceIndex === 1 ? 'complete' : 'advance',
        message: sentenceDone ? `这一句已切完。+${points} 分`
          : `${target.kind === 'emphasis' ? '已还原强调，主句谓语留在原位。' : `「${target.label}」已收进页边。`}+${points} 分`,
      };
    },
  };
  return { ...definition, sentenceFor };
}

import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import { appRoot, exactInventory, hash, loadSources, manifest, readDocuments, sourceRoot } from './content/source.mjs';
import { renderFormulas, requireAt, sourceModel, textOf } from './content/markdown.mjs';
import { createRecords } from './content/records.mjs';
import { compileLectures, compileMonths, compileWorkshop, registerCsLectureLinks } from './content/lectures.mjs';
import { compileCollections } from './content/questions.mjs';
import { compileChart } from './content/charts.mjs';
import { compileSearchIndex } from './content/search-index.mjs';

const definitions = relative => JSON.parse(readFileSync(resolve(appRoot, 'content', relative), 'utf8'));
const validateSchema = new Ajv2020({ allErrors: true }).compile(definitions('schema/pack.schema.json'));
const annotations = {
  remediate: definitions('annotations/remediate.json'),
  rubrics: definitions('annotations/rubrics.json'),
  visuals: definitions('annotations/visuals.json'),
  csVisuals: definitions('annotations/cs-visuals.json').cs,
  sentences: definitions('annotations/sentences.json'),
};

function ensure(actual, expected, label) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(label + '应为 ' + JSON.stringify(expected) + '，实际为 ' + JSON.stringify(actual));
  }
}

function compileVisuals(sources, model, readers, collections, { math, essays }, cs) {
  ensure(math.length, 25, '数学图解挂载槽数量');
  ensure(essays.length, 7, '英语作文配图数量');
  ensure(cs.length, 13, '408 实验室挂载槽数量');
  const questions = new Map([...collections.values()].flatMap(entry => entry.compiled.map(question => [question.id, question])));
  const placed = new Set();
  function sourceAt({ documentId, line }) {
    const doc = sources.get(documentId);
    if (!doc || !doc.lines[line - 1]?.text.trim()) throw new Error('图解原文锚点无效 ' + documentId + '/' + line);
    return { doc, line, from: doc.offsetAt(line), to: doc.lines[line - 1].end };
  }
  function attachToLesson(info, figure) {
    const { doc, line } = info;
    const lesson = readers.get(doc.id)?.lessons?.findLast(lesson => lesson.line <= line);
    requireAt(Boolean(lesson), doc, info.from, '图解需归属具体课节 ' + figure.id);
    lesson.figures.push(figure);
    return lesson.id;
  }
  function checkQuestionAnchor(question, reference, side) {
    const info = sourceAt(reference);
    const doc = sources.get(reference.documentId);
    const parts = question.id.split('.');
    const owner = collections.get(parts.slice(0, -1).join('.'));
    const index = owner.compiled.findIndex(entry => entry.id === question.id);
    const chapter = owner.pairs[index][side];
    const docId = side === 'prompt' ? owner.overview.id : question.reviewProjection.source.doc;
    requireAt(docId === doc.id && chapter.line <= info.line && info.from < chapter.until,
      doc, info.from, '图解题号挂载与原题不符 ' + question.id);
    return info;
  }
  for (const visual of [...math, ...cs]) {
    const id = 'figure.' + visual.id;
    if (placed.has(visual.id)) throw new Error('图解编号重复 ' + visual.id);
    const lectureRefs = [];
    const sourcesOfFigure = [];
    const attachedLessons = new Set();
    const isCs = visual.id.startsWith('cs-');
    for (const ref of visual.lectures) {
      const info = sourceAt(ref);
      requireAt(!isCs || (info.doc.scope === 'cs' && info.doc.headings.some(heading => heading.depth === 2 && heading.line === info.line)),
        info.doc, info.from, '408 实验室应锚定课节标题');
      const kind = isCs ? { isCs: true } : { isMath: true };
      const lessonId = attachToLesson(info, { id: visual.id, line: info.line, ...kind });
      requireAt(!ref.lessonId || ref.lessonId === lessonId, info.doc, info.from, '图解课节编号与行号不符');
      attachedLessons.add(lessonId);
      sourcesOfFigure.push(model.fragment(info.doc, info.from, info.to, 'source', 'reader'));
    }
    lectureRefs.push(...attachedLessons);
    const questionIds = [];
    for (const ref of visual.questions) {
      const question = questions.get(ref.questionId);
      if (!question || isCs && (question.scope !== 'cs' || !ref.review)) throw new Error('图解题目或解析锚点无效 ' + ref.questionId);
      const info = checkQuestionAnchor(question, ref.source, 'prompt');
      const review = ref.review && checkQuestionAnchor(question, ref.review, 'solution');
      const projection = question.reviewProjection;
      projection.visuals = [...(projection.visuals ?? []), visual.id];
      questionIds.push(question.id);
      sourcesOfFigure.push(model.fragment(info.doc, info.from, info.to, 'source', 'prompt'));
      if (review) sourcesOfFigure.push(model.fragment(review.doc, review.from, review.to, 'source', 'review'));
      const record = model.records.get(question.id);
      record.refs.figures = [...(record.refs.figures ?? []), id];
    }
    model.record(id, 'figure', isCs ? 'cs' : visual.scope, { source: sourcesOfFigure }, { lessons: lectureRefs, questions: questionIds });
    placed.add(visual.id);
  }
  for (const visual of essays) {
    const id = 'figure.' + visual.id;
    if (placed.has(visual.id)) throw new Error('图解编号重复 ' + visual.id);
    const info = sourceAt(visual.source);
    const chart = visual.chart ? compileChart(visual.id, info.doc.raw) : undefined;
    const data = { id: visual.id, ...(chart && { chart }) };
    let links = {};
    if (visual.questionId) {
      const question = questions.get(visual.questionId);
      if (!question) throw new Error('写作配图未能找到题目 ' + visual.questionId);
      checkQuestionAnchor(question, visual.source, 'prompt');
      question.promptProjection.figure = data;
      links = { questions: [question.id] };
      model.records.get(question.id).refs.figures = [id];
    } else {
      links = { lessons: [attachToLesson(info, { ...data, line: info.line })] };
    }
    model.record(id, 'figure', info.doc.scope, {
      source: [model.fragment(info.doc, info.from, info.to, 'source', visual.questionId ? 'prompt' : 'reader')],
    }, links);
    placed.add(visual.id);
  }
  return placed.size;
}

function recordDiagnosis(sources, model) {
  const diagnoses = [
    ['math.diag', '得分', ['math.hs.s01', 'math.hs.s01', 'math.calc-up.s01', 'math.calc-up.s04']],
    ['en.diag', '总分', ['en.grammar.s02', 'en.vocab.s03', 'en.sentences.s01', 'en.reading.s01']],
    ['cs.diag', '总分', ['cs.pre.pre01']],
  ];
  for (const [id, title, lessons] of diagnoses) {
    const document = sources.get(id);
    const table = document.root.children.find(node => node.type === 'table' && textOf(node.children[0].children[0]) === title);
    requireAt(table?.children.length === 5, document, 0, '摸底卷诊断表须有四个分档');
    table.children.slice(1).forEach((row, index) => model.record(id + '.route-' + (index + 1), 'route', document.scope,
      { source: [model.fragment(document, row.position.start.offset, row.position.end.offset, 'cell', 'review')] },
      { owner: [id], ...(lessons[index] && { lesson: [lessons[index]] }),
        ...(id === 'cs.diag' && index === 3 && { papers: ['cs.mock.1', 'cs.mock.2'] }) }));
  }
}

function formatCounts(sources, formulas) {
  const heads = [0, 0, 0, 0, 0];
  let tableRows = 0;
  let quoteLines = 0;
  let textFences = 0;
  let cFences = 0;
  for (const source of sources) {
    cFences += source.root.children.filter(node => node.type === 'code' && node.lang === 'c').length;
    for (const line of source.lines) {
      const head = line.text.match(/^(#{1,5})[ \t]+\S/);
      if (head) heads[head[1].length - 1]++;
      if (/^\|.*\|\s*$/.test(line.text)) tableRows++;
      if (/^>\s?.*$/.test(line.text)) quoteLines++;
      if (/^\x60{3,}text[\t ]*$/.test(line.text)) textFences++;
    }
  }
  return { heads, tableRows, quoteLines, textFences, cFences,
    formulas: formulas.length, displayFormulas: formulas.filter(item => item.display).length };
}

function collectMetrics(sources, collections, workshop, formulas, figureCount, lessons) {
  const documents = [...sources.values()];
  const isCs = document => document.scope === 'cs';
  const counts = formatCounts(documents, formulas);
  const legacy = formatCounts(documents.filter(document => !isCs(document)), formulas.filter(formula => !isCs(sources.get(formula.doc))));
  const cs = formatCounts(documents.filter(isCs), formulas.filter(formula => isCs(sources.get(formula.doc))));
  const allCollections = [...collections.values()];
  const papers = allCollections.filter(entry => entry.overview.code);
  const questionCounts = { math: 0, english: 0, cs: 0 };
  const stats = {};
  const choiceCounts = { math: 0, english: 0, cs: 0 };
  let fills = 0;
  let passages = 0;
  let bilingual = 0;
  for (const entry of allCollections) {
    questionCounts[entry.overview.subject] += entry.compiled.length;
    choiceCounts[entry.overview.subject] += entry.compiled.filter(question => question.grade.method === 'letter').length;
    fills += entry.compiled.filter(question => ['scalar', 'interval', 'line', 'pair'].includes(question.grade.method)).length;
    passages += entry.prompt.passages.length;
    const paragraphs = entry.review.passages.reduce((count, item) => count + item.paragraphs.length, 0);
    bilingual += paragraphs;
    if (['201', '204'].includes(entry.overview.code)) {
      stats[entry.overview.code] = [entry.compiled.filter(item => item.grade.method === 'letter').length,
        entry.compiled.reduce((count, item) => count + item.explainOptions.length, 0), paragraphs];
    }
  }
  const scores = papers.map(entry => entry.compiled.reduce((count, item) => count + item.max2, 0) / 2);
  const models = sources.get('en.writing').headings.filter(heading => heading.title === '完整范文').length;
  const paperModels = ['201','204'].map(code => sources.get('en.mock.' + code + '.review').headings.filter(heading => (
    heading.depth === 5 && /(?:保底|高分)范文/.test(heading.title))).length);
  const csLessonCount = lessons.filter(lesson => lesson.scope === 'cs').length;
  const csPapers = papers.filter(entry => entry.overview.subject === 'cs');
  const csReviewLessons = new Set(csPapers.flatMap(entry => entry.compiled.flatMap(question => question.remediate)));
  const legacyChoices = choiceCounts.math + choiceCounts.english;
  ensure(legacy.heads, [32,179,402,436,8], '数英 H1–H5 标题行数');
  ensure([legacy.tableRows, legacy.quoteLines, legacy.textFences, legacy.formulas, legacy.displayFormulas],
    [823,72,4,6207,388], '数英表格、引用、文本图和公式数量');
  ensure([cs.cFences, cs.textFences, cs.formulas, cs.displayFormulas, csLessonCount, csReviewLessons.size],
    [19,154,1479,14,78,78], '408 C 代码、ASCII 图、公式、课节及试卷回查覆盖');
  ensure(questionCounts, { math: 154, english: 218, cs: 224 }, '各学科题量');
  ensure(choiceCounts.cs, 185, '408 单选题数量');
  ensure([legacyChoices, fills, passages, bilingual, models, ...paperModels, figureCount, lessons.length - csLessonCount],
    [196,12,22,101,10,4,4,45,122], '选择、填空、阅读材料、英中段对、范文、配图、课节数量');
  ensure(stats, { '201': [45,195,34], '204': [45,195,30] }, '英模答案键、逐项排错及英中段对数量');
  ensure(scores, [100,100,150,150,100,100,100,150,150], '九套试卷总分');
  return { ...counts, legacy, cs, csLessonCount, questionCounts, choiceCounts, choices: legacyChoices + choiceCounts.cs,
    fills, passages, bilingual, models, paperModels, figureCount, lessonCount: lessons.length,
    paperScores: scores, englishMock: stats, vocab: [workshop.words.length, workshop.roots.length, workshop.senses.length],
    sentences: workshop.sentences.length };
}

export function compileContent(input = loadSources(), { checkHashes = true } = {}) {
  const { documents, packId } = readDocuments(input, checkHashes);
  const model = createRecords();
  const mathCache = new Map();
  const csLectureLinks = new Map();
  const sources = new Map(documents.map(document => [document.id, sourceModel(document, mathCache, csLectureLinks)]));
  registerCsLectureLinks(sources, csLectureLinks);
  const docs = [...sources.values()].map(source => model.document(source));
  const formulas = [];
  for (const source of sources.values()) {
    if (source.id.startsWith('en.')) continue;
    for (const math of renderFormulas(source, mathCache)) {
      const mathId = source.id + '.formula-' + (math.start + 1);
      const tileId = source.id + '/reader.math.' + math.start + '.' + math.end;
      const ref = model.fragments.has(tileId) ? tileId : model.fragment(source, math.start, math.end, 'math', 'reader', math.html);
      model.record(mathId, 'formula', source.scope, { expression: [ref] });
      formulas.push({ ...math, doc: source.id });
    }
  }
  const { allLessons, readers } = compileLectures(sources, model);
  const months = compileMonths(sources.get('guide.route'), model);
  const collections = compileCollections(manifest, sources, model, annotations);
  const figures = compileVisuals(sources, model, readers, collections, annotations.visuals, annotations.csVisuals);
  const workshop = compileWorkshop(sources, model, annotations.sentences, collections);
  recordDiagnosis(sources, model);
  const stats = collectMetrics(sources, collections, workshop, formulas, figures, allLessons);
  for (const [cs, expected] of [[false, manifest.formulaSha256], [true, manifest.csFormulaSha256]]) {
    const items = formulas.filter(item => item.doc.startsWith('cs.') === cs);
    const digest = hash(JSON.stringify(items.map(({ doc, raw, display }) => [doc, raw, display])));
    if (digest !== expected) throw new Error('公式原文 SHA-256 不符，公式存在与基线不同的字符');
  }
  model.validate(docs);
  const pack = { version: 1, packId, documents: docs, fragments: [...model.fragments.values()], records: [...model.records.values()] };
  if (!validateSchema(pack)) throw new Error('教材包未通过 JSON Schema 2020-12：' + JSON.stringify(validateSchema.errors.slice(0, 8)));
  const index = {
    packId,
    previousPackId: manifest.previousPackId,
    documents: [...sources.values()].map(({ id, title, path, scope, role }) => ({ id, title, path, scope, role })),
    lessons: allLessons,
    collections: [...collections.values()].map(entry => entry.overview),
    months,
    reviewIds: [...workshop.words, ...workshop.roots, ...workshop.senses].map(card => card.id),
    sentenceIds: workshop.sentences.map(sentence => sentence.id),
  };
  const search = compileSearchIndex(sources, model, allLessons, collections, workshop, packId);
  return { pack, index, readers, collections, workshop, stats, formulas, search };
}

function report({ pack, stats, search, collections }) {
  console.log('PASS ' + pack.documents.length + ' Markdown documents, ' + pack.documents.reduce((n, doc) => n + Buffer.byteLength(doc.raw), 0)
    + ' bytes reconstructed from source fragments');
  console.log('PASS source set SHA-256 ' + pack.packId);
  console.log('PASS H1–H5 ' + stats.heads.join('/') + '; ' + stats.tableRows + ' table rows; ' + stats.quoteLines + ' quote lines; '
    + stats.textFences + ' text fences');
  console.log('PASS ' + stats.formulas + ' KaTeX formulas (' + stats.displayFormulas + ' display), HTML + MathML, zero errors');
  console.log('PASS 596 questions (154 math + 218 English + 224 408); ' + stats.choices + ' choice keys; ' + stats.fills + ' equivalent math fills');
  console.log('PASS 408: ' + stats.choiceCounts.cs + ' choices / ' + (stats.questionCounts.cs - stats.choiceCounts.cs) + ' written; '
    + stats.cs.cFences + ' C blocks / ' + stats.cs.textFences + ' ASCII diagrams / '
    + stats.cs.formulas + ' KaTeX formulas (' + stats.cs.displayFormulas + ' display)');
  console.log('PASS 408 remediation reaches all 78 lessons from timed-paper reviews; ' + annotations.csVisuals.length + ' registered lab IDs');
  console.log('PASS nine paper totals ' + stats.paperScores.join('/') + '; ' + stats.lessonCount + ' four-step lessons; ' + stats.figureCount + ' visual mappings');
  console.log('PASS ' + stats.vocab.join('/') + ' core words / roots / secondary senses; ' + stats.sentences + ' sentence annotations');
  console.log('PASS English 201 / 204 keys, option explanations, bilingual paragraphs: '
    + stats.englishMock['201'].join('/') + ' and ' + stats.englishMock['204'].join('/'));
  console.log('PASS ' + stats.passages + ' passages; ' + stats.bilingual + ' bilingual paragraph pairs; writing models '
    + [stats.models, ...stats.paperModels].join('/'));
  console.log('PASS JSON Schema Draft 2020-12, cross-references, prompt and review data for all ' + collections.size + ' collections');
  console.log('PASS search-index.json ' + search.bytes + ' bytes; ' + search.index.entries.length + ' entries ('
    + Object.entries(search.counts).map(([kind, count]) => kind + ' ' + count).join(', ') + ')');
}

async function writeOutput(result) {
  async function json(filename, value) {
    const target = resolve(appRoot, filename);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, JSON.stringify(value) + '\n', 'utf8');
  }
  await json('generated/pack.json', result.pack);
  await Promise.all([
    json('public/data/index.json', result.index),
    json('public/data/search-index.json', result.search.index),
    json('public/data/workshop.json', result.workshop),
    ...[...result.readers].map(([id, data]) => json('public/data/lectures/' + id + '.json', data)),
    ...[...result.collections].flatMap(([id, data]) => [
      json('public/data/prompt/' + id + '.json', data.prompt),
      json('public/data/review/' + id + '.json', data.review),
      ...(data.hints ? [json('public/data/hint/' + id + '.json', data.hints), json('public/data/step/' + id + '.json', data.steps)] : []),
    ]),
  ]);
  await mkdir(resolve(appRoot, 'public/data/source'), { recursive: true });
  for (const { path } of manifest.validators) {
    await copyFile(resolve(sourceRoot, path), resolve(appRoot, 'public/data/source', path.split('/').at(-1)));
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    exactInventory();
    const result = compileContent();
    await writeOutput(result);
    report(result);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

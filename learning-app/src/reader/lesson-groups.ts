export type LessonStep = 'brief' | 'examWeight' | 'steps' | 'example';

export type LessonBlock = {
  line: number;
  html: string;
  step: LessonStep | 'extra';
};

export type LessonGroup = {
  kind: 'steps' | 'question' | 'solution' | 'pitfalls' | 'example';
  label: string;
  blocks: LessonBlock[];
};

function labelText(html: string) {
  // The compiler emits both visible glyphs and MathML for math. Keep labels short and in plain text.
  return html.split(/<span class="katex\b/u, 1)[0].replace(/<[^>]+>/gu, '').replace(/&amp;/gu, '&').trim();
}

function shortLabel(text: string) {
  const phrase = text.split(/[。！？；，、：]/u, 1)[0].trim();
  return phrase.length > 17 ? `${phrase.slice(0, 16)}…` : phrase;
}

export function standaloneLessonLabel(html: string) {
  const heading = /^\s*<p\b[^>]*>\s*<strong>([\s\S]+?)<\/strong>\s*<\/p>\s*$/u.exec(html);
  return heading && !/<\/?strong\b/u.test(heading[1]) ? labelText(heading[1]) : undefined;
}

function operationGroups(blocks: LessonBlock[]) {
  const groups: LessonGroup[] = [];
  for (const block of blocks) {
    const marker = /^(第\s*\d+\s*步)[\s、，：,.:．。)）-]*(.*)/u.exec(labelText(block.html));
    const orderedList = /^\s*<ol[\s>]/u.test(block.html);
    if (marker || orderedList || !groups.length) {
      const phrase = marker && shortLabel(marker[2]);
      const number = marker ? marker[1].replace(/\s+/gu, '') : `步骤 ${groups.length + 1}`;
      groups.push({ kind: 'steps', label: phrase ? `${number} ${phrase}` : number, blocks: [] });
    }
    groups.at(-1)!.blocks.push(block);
  }
  return groups;
}

function exampleGroups(blocks: LessonBlock[]): LessonGroup[] {
  const headings = blocks.map(block => standaloneLessonLabel(block.html));
  const answer = headings.indexOf('解答');
  let pitfalls = headings.indexOf('避坑');
  if (pitfalls === -1) {
    for (let i = blocks.length - 1; i >= 0 && /^\s*<ul[\s>]/u.test(blocks[i].html); i -= 1) pitfalls = i;
    if (pitfalls === 0) pitfalls = -1;
  }
  const groups: LessonGroup[] = [];
  if (answer >= 0) {
    if (answer > 0) groups.push({ kind: 'question', label: '题目', blocks: blocks.slice(0, answer) });
    const end = pitfalls > answer ? pitfalls : blocks.length;
    let start = answer;
    let label = '解答';
    for (let i = answer + 1; i < end; i += 1) {
      const heading = headings[i];
      if (!heading) continue;
      // Let an opening 解答 label travel with the first actual teaching action.
      if (i > start + 1 || start !== answer) {
        groups.push({ kind: 'solution', label, blocks: blocks.slice(start, i) });
        start = i;
      }
      label = shortLabel(heading);
    }
    groups.push({ kind: 'solution', label, blocks: blocks.slice(start, end) });
  } else {
    const body = pitfalls >= 0 ? blocks.slice(0, pitfalls) : blocks;
    if (body.length) groups.push({ kind: 'example', label: '例题', blocks: body });
  }
  if (pitfalls >= 0 && pitfalls > answer) {
    groups.push({ kind: 'pitfalls', label: '避坑', blocks: blocks.slice(pitfalls) });
  }
  return groups;
}

export function groupLessonBlocks(sections: readonly LessonBlock[]): LessonGroup[] {
  return [
    ...operationGroups(sections.filter(block => block.step === 'steps')),
    ...exampleGroups(sections.filter(block => block.step === 'example')),
  ];
}

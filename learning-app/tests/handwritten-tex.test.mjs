import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import katex from 'katex';
import { formatHandwrittenTex } from '../scripts/content/handwritten-tex.mjs';

const tex = String.raw;
const examples = [
  [tex`1/(1\cdot 2)+1/(2\cdot 3)+1/(3\cdot 4)`,
    tex`\dfrac{1}{1\cdot 2}+\dfrac{1}{2\cdot 3}+\dfrac{1}{3\cdot 4}`],
  [tex`1/k-1/(k+1)=1/[k(k+1)]`, tex`\dfrac{1}{k}-\dfrac{1}{k+1}=\dfrac{1}{k(k+1)}`],
  [tex`1-1/2+1/2-1/3+1/3-1/4=3/4`,
    tex`1-\dfrac{1}{2}+\dfrac{1}{2}-\dfrac{1}{3}+\dfrac{1}{3}-\dfrac{1}{4}=\dfrac{3}{4}`],
  [tex`[x^2-x^3/3]_0^2`, tex`\left[x^2-\dfrac{x^3}{3}\right]_0^2`],
  [tex`(1/x)/(-1/x^2)`, tex`\dfrac{\frac{1}{x}}{-\frac{1}{x^2}}`],
  [tex`(x^2-4)/(x-2)`, tex`\dfrac{x^2-4}{x-2}`],
  [tex`(2x^2+3x+1)/(x-1)`, tex`\dfrac{2x^2+3x+1}{x-1}`],
  [tex`(a+b)(c+d)/2`, tex`\dfrac{(a+b)(c+d)}{2}`],
  [tex`y^2/(2x)`, tex`\dfrac{y^2}{2x}`],
  [tex`f(u)=1/(u-1)`, tex`f(u)=\dfrac{1}{u-1}`],
  [tex`-1/2`, tex`-\dfrac{1}{2}`],
  [tex`1 - 1/2`, tex`1 - \dfrac{1}{2}`],
  [tex`a/b/c`, tex`\dfrac{\frac{a}{b}}{c}`],
  [tex`a/(b/c)`, tex`\dfrac{a}{\frac{b}{c}}`],
  [tex`1/\sqrt2`, tex`\dfrac{1}{\sqrt2}`],
  [tex`\sqrt{x+1}/\sqrt{y+2}`, tex`\dfrac{\sqrt{x+1}}{\sqrt{y+2}}`],
  [tex`\cos 2x/x`, tex`\dfrac{\cos 2x}{x}`],
  [tex`\ln(1+x)/(1+x)`, tex`\dfrac{\ln(1+x)}{1+x}`],
  [tex`\arctan x/x`, tex`\dfrac{\arctan x}{x}`],
  [tex`e^{2x}/(1-u)^2`, tex`\dfrac{e^{2x}}{(1-u)^2}`],
  [tex`f'(x)/(2x)`, tex`\dfrac{f'(x)}{2x}`],
  [tex`1/f'(x)`, tex`\dfrac{1}{f'(x)}`],
  [tex`u_2=v_2-(v_2\cdot u_1)/(u_1\cdot u_1)u_1`,
    tex`u_2=v_2-\dfrac{v_2\cdot u_1}{u_1\cdot u_1}u_1`],
  [tex`\mathbf u=\mathbf v/\|\mathbf v\|`, tex`\mathbf u=\dfrac{\mathbf v}{\|\mathbf v\|}`],
  [tex`3|x|/2`, tex`\dfrac{3|x|}{2}`],
  [tex`\lim_{x\to0}\sin x/x`, tex`\lim\limits_{x\to0}\dfrac{\sin x}{x}`],
  [tex`\sum_{k=0}^\infty x^{k+1}/(k+1)`,
    tex`\sum\limits_{k=0}^\infty \dfrac{x^{k+1}}{k+1}`],
  [tex`\int_0^1 u(1-u)^2/2\,du`, tex`\displaystyle\int_0^1 \dfrac{u(1-u)^2}{2}\,du`],
  [tex`\iint_D x/y\,dx\,dy`, tex`\displaystyle\iint_D \dfrac{x}{y}\,dx\,dy`],
  [tex`\iiint_D x/y\,dx\,dy`, tex`\displaystyle\iiint_D \dfrac{x}{y}\,dx\,dy`],
  [tex`\oint_C 1/z\,dz`, tex`\displaystyle\oint_C \dfrac{1}{z}\,dz`],
  [tex`e^{-x^2/2}`, tex`e^{-\frac{x^2}{2}}`],
  [tex`\log_{1/2}(1/4)`, tex`\log_{\frac{1}{2}}\left(\dfrac{1}{4}\right)`],
  [tex`{\frac{1}{2}}`, tex`{\dfrac{1}{2}}`],
  [tex`\frac{1/2}{x/(1+x)}`, tex`\dfrac{\frac{1}{2}}{\frac{x}{1+x}}`],
  [tex`a^{\frac{1}{2}}`, tex`a^{\frac{1}{2}}`],
  [tex`a\le b\leq c\ge d\geq e`, tex`a\leqslant b\leqslant c\geqslant d\geqslant e`],
  [tex`\left(1/2\right)`, tex`\left(\dfrac{1}{2}\right)`],
  [tex`\Bigl[1/2\Bigr]`, tex`\Bigl[\dfrac{1}{2}\Bigr]`],
  [tex`\begin{cases} 1/(x-2),&x>2\\2/3,&x\le2\end{cases}`,
    tex`\begin{cases} \dfrac{1}{x-2},&x>2\\\dfrac{2}{3},&x\leqslant2\end{cases}`, true],
  [tex`\begin{pmatrix} a/b & c/d \\ e/f & g/h\end{pmatrix}`,
    tex`\begin{pmatrix} \dfrac{a}{b} & \dfrac{c}{d} \\ \dfrac{e}{f} & \dfrac{g}{h}\end{pmatrix}`, true],
  [tex`\text{数一/数二}+\mathrm{m/s}+\operatorname{a/b}+1/2`,
    tex`\text{数一/数二}+\mathrm{m/s}+\operatorname{a/b}+\dfrac{1}{2}`],
  [tex`\left/x/y\right/+\not/+\big/`, tex`\left/\dfrac{x}{y}\right/+\not/+\big/`],
  [tex`\left (a+b\right )/2`, tex`\dfrac{a+b}{2}`],
  [tex`\{1/2\}`, tex`\left\{\dfrac{1}{2}\right\}`],
  [tex`(1,-1)/\sqrt2`, tex`\dfrac{(1,-1)}{\sqrt2}`],
  [tex`\frac12+x^{\dfrac{1}{2}}`, tex`\dfrac12+x^{\frac{1}{2}}`],
  [tex`\sqrt[1/2]{a/b}`, tex`\sqrt[\frac{1}{2}]{\dfrac{a}{b}}`],
  [tex`\sum\nolimits_{k=0}^1 1/k+\prod_{k=1}^2 a_k/k`,
    tex`\sum\nolimits_{k=0}^1 \dfrac{1}{k}+\prod_{k=1}^2 \dfrac{a_k}{k}`],
  [tex`{\displaystyle\int_0^1 x/2\,dx}+\int_0^1 x/3\,dx`,
    tex`{\displaystyle\int_0^1 \dfrac{x}{2}\,dx}+\int_0^1 \dfrac{x}{3}\,dx`, true],
  [tex`(\int_0^1 x/y dx)`, tex`\left(\displaystyle\int_0^1 \dfrac{x}{y} dx\right)`],
  [tex`\begin{cases}\int_0^1 x/2\,dx,&x<1\\[2pt]x/3,&x\ge1\end{cases}`,
    tex`\begin{cases}\int_0^1 \dfrac{x}{2}\,dx,&x<1\\[2pt]\dfrac{x}{3},&x\geqslant1\end{cases}`],
  [tex`\begin{array}{c|c}(a/b&c/d)\end{array}`,
    tex`\begin{array}{c|c}(\dfrac{a}{b}&\dfrac{c}{d})\end{array}`],
  [tex`a/b\cdot c`, tex`\dfrac{a}{b}\cdot c`],
  ['a% numerator / comment\n/% denominator / comment\nb',
    '\\dfrac{a% numerator / comment\n}{% denominator / comment\nb}'],
];

function render(tex, displayMode) {
  return katex.renderToString(tex, {
    displayMode, throwOnError: true, trust: false, strict: 'ignore', output: 'htmlAndMathml',
  });
}

test(examples.length + ' textbook TeX examples render exactly as expected', () => {
  for (const [raw, expected, displayMode = false] of examples) {
    const formatted = formatHandwrittenTex(raw, { displayMode });
    assert.equal(formatted, expected, raw);
    assert.doesNotMatch(render(formatted, displayMode), /class="katex-error"/, raw);
    assert.equal(formatHandwrittenTex(formatted, { displayMode }), formatted, raw);
  }
});

test('fractions stop at relation signs, punctuation and explicit TeX spaces', () => {
  const separators = [
    '+', '-', '=', '<', '>', ',', ';', ':', '|',
    tex`\ne`, tex`\neq`, tex`\to`, tex`\rightarrow`, tex`\Rightarrow`, tex`\iff`,
    tex`\sim`, tex`\approx`, tex`\equiv`, tex`\mid`, tex`\pm`, tex`\mp`,
    tex`\quad`, tex`\qquad`, tex`\,`, tex`\;`, '\\ ',
  ];
  for (const separator of separators) {
    const raw = ['a/b', separator, 'c/d'].join(' ');
    const formatted = formatHandwrittenTex(raw);
    assert.equal(formatted, [tex`\dfrac{a}{b}`, separator, tex`\dfrac{c}{d}`].join(' '), raw);
    assert.doesNotMatch(render(formatted, false), /class="katex-error"/, raw);
  }
});

const literalArgument = /^\\(?:text[a-z]*|mathrm|operatorname\*?)$/;
const slashArgument = /^\\(?:not|left|right|middle|(?:big|Big|bigg|Bigg)[lmr]?)$/;

function countMathSlashes(tex) {
  // Count slash tokens independently of the formatter, leaving literal arguments and delimiters alone.
  let literalDepth = 0;
  let previous = '';
  let count = 0;
  for (const [token] of tex.matchAll(/\\operatorname\*|\\(?:[a-zA-Z]+|[\s\S])|%[^\r\n]*|\S/gu)) {
    if (token.startsWith('%')) continue;
    if (literalDepth) {
      if (token === '{') literalDepth++;
      if (token === '}') literalDepth--;
    } else if (token === '{' && literalArgument.test(previous)) {
      literalDepth = 1;
    } else if (token === '/' && !slashArgument.test(previous)) {
      count++;
    }
    previous = token;
  }
  return count;
}

const countFractions = html => [...html.matchAll(/class="mfrac"/g)].length;
const annotation = /<annotation encoding="application\/x-tex">([^<]*)<\/annotation>/u;
const displayWrapper = /^<div class="math-scroll"[^>]*>([\s\S]*)<\/div>$/u;
const sourceAnnotation = html => html.match(annotation)?.[1].replaceAll('&#39;', '&#x27;').replaceAll('\r\n', '\n');

test('compiled corpus renders 5,967 formulas and replaces every mathematical slash', t => {
  const pack = JSON.parse(readFileSync(new URL('../generated/pack.json', import.meta.url), 'utf8'));
  const documents = new Map(pack.documents.map(document => [document.id, document.raw]));
  const fragments = new Map(pack.fragments.map(fragment => [fragment.id, fragment]));
  const formulas = pack.records.filter(record => record.kind === 'formula');
  assert.equal(formulas.length, 5967);
  assert.equal(formulas.filter(formula => formula.scope === 'cs').length, 1104);
  const legacy = { upgraded: 0, changedFormulas: 0 };
  const cs = { upgraded: 0, changedFormulas: 0 };

  for (const formula of formulas) {
    const fragment = fragments.get(formula.fields.expression[0]);
    const source = documents.get(fragment.doc).slice(fragment.start, fragment.end);
    const displayMode = source.startsWith('$$');
    const delimiterLength = displayMode ? 2 : 1;
    const value = source.slice(delimiterLength, -delimiterLength);
    const raw = displayMode ? value.trim() : value;
    const label = formula.id + ' ' + raw;
    const formatted = formatHandwrittenTex(raw, { displayMode });
    const html = render(formatted, displayMode);
    const original = formatted === raw ? html : render(raw, displayMode);
    const compiled = fragment.html.replace(displayWrapper, '$1');
    assert.equal(countMathSlashes(formatted), 0, label + ' has a remaining mathematical slash');
    assert.ok(compiled.replace(annotation, '') === html.replace(annotation, ''),
      label + ' renders differently from the compiled pack');
    assert.equal(sourceAnnotation(compiled), sourceAnnotation(original), label + ' did not preserve its original TeX annotation');
    assert.doesNotMatch(html, /class="katex-error"/, label);

    const slashCount = countMathSlashes(raw);
    if (slashCount > 0) {
      const added = countFractions(html) - countFractions(original);
      assert.equal(added, slashCount, label + ' has an incorrect stacked fraction count');
      const counts = formula.scope === 'cs' ? cs : legacy;
      counts.upgraded += added;
      counts.changedFormulas++;
    }
  }

  assert.deepEqual(legacy, { upgraded: 806, changedFormulas: 573 });
  t.diagnostic('5967/5967 KaTeX formulas, 0 render errors, 0 remaining mathematical slashes. '
    + (legacy.upgraded + cs.upgraded) + ' slash fractions in ' + (legacy.changedFormulas + cs.changedFormulas) + ' formulas became stacked fractions.');
});

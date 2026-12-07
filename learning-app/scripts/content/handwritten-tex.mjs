// Keep the original spelling and spacing of tokens. TeX control words, control
// symbols, verbatim text and comments must be read before individual math characters.
const tokenPattern = /\\verb\*([^ \r\n]).*?\1|\\verb([^*a-zA-Z \r\n]).*?\2|\\[a-zA-Z@]+|\\(?:[ \t\r\n]+|.)|%[^\r\n]*(?:\r\n?|\n|$)|[ \t\r\n]+|./gsu;

const words = text => new Set(text.trim().split(/\s+/));
const relations = words(String.raw`
  \ne \neq \le \leq \ge \geq \leqslant \geqslant \lt \gt \ll \gg \leqq \geqq
  \to \gets \rightarrow \leftarrow \leftrightarrow \longrightarrow \longleftarrow
  \longleftrightarrow \Rightarrow \Leftarrow \Leftrightarrow \Longrightarrow
  \Longleftarrow \Longleftrightarrow \mapsto \implies \impliedby \iff
  \sim \simeq \approx \cong \equiv \propto \in \notin \ni \subset \subseteq
  \supset \supseteq \nsubseteq \nsupseteq \parallel \perp \mid \nmid
  \cap \cup \setminus \circ \oplus \otimes \div \mod \bmod \pm \mp
  \ldots \cdots \dots \colon \quad \qquad \, \: \; \! \enspace \thinspace
  \medspace \thickspace \negthinspace \negmedspace \negthickspace \space
  \displaystyle \textstyle \scriptstyle \scriptscriptstyle
  \over \atop \choose
`);
const separators = new Set('+-=<>≤≥≠≈≡∈∉−±∓,:;?。．，、；：？！~'.split(''));
const rowSeparators = words(String.raw`& \\ \cr`);
const multiplication = words(String.raw`* · × \cdot \times \ast`);
const integrals = words(String.raw`\int \iint \iiint \iiiint \oint \oiint \oiiint \smallint`);
const prefixOperators = words(String.raw`
  \lim \liminf \limsup \sum \prod \coprod \bigcap \bigcup \bigsqcup \bigvee \bigwedge
  \bigodot \bigoplus \bigotimes \biguplus
`);
const limitModifiers = words(String.raw`\limits \nolimits \displaylimits`);
const inequalities = new Map([
  ['\\le', '\\leqslant'], ['\\leq', '\\leqslant'], ['\\ge', '\\geqslant'], ['\\geq', '\\geqslant'],
]);
const textCommands = words(String.raw`
  \text \textrm \textnormal \textsf \texttt \textbf \textmd \textit \textup \emph \url
`);
const argumentModes = new Map();
for (const name of textCommands) argumentModes.set(name, ['opaque']);
for (const name of ['\\mathrm', '\\operatorname', '\\not']) {
  argumentModes.set(name, ['opaque']);
}
for (const name of ['\\frac', '\\dfrac', '\\tfrac', '\\binom', '\\dbinom', '\\tbinom']) {
  argumentModes.set(name, ['compact', 'compact']);
}
for (const name of words(String.raw`
  \bar \overline \underline \vec \hat \widehat \tilde \widetilde \dot \ddot
  \dddot \acute \grave \breve \check \mathbb \mathbf \mathsf \mathtt \mathit
  \boldsymbol \mathcal \mathscr \mathfrak \mathnormal \pmb \cancel \bcancel \xcancel
`)) argumentModes.set(name, ['math']);
for (const name of ['\\overset', '\\underset', '\\stackrel']) argumentModes.set(name, ['compact', 'math']);
for (const name of words(String.raw`
  \xrightarrow \xleftarrow \xleftrightarrow \xRightarrow \xLeftarrow \xLeftrightarrow
  \xhookrightarrow \xhookleftarrow \xmapsto \xlongequal
`)) {
  argumentModes.set(name, ['index', 'compact']);
  relations.add(name);
}
argumentModes.set('\\sqrt', ['index', 'math']);
argumentModes.set('\\cfrac', ['option', 'compact', 'compact']);
argumentModes.set('\\textcolor', ['opaque', 'math']);

const fencePairs = new Map([
  ['(', ')'], ['[', ']'], ['\\lparen', '\\rparen'], ['\\lbrack', '\\rbrack'],
  ['\\{', '\\}'], ['\\lbrace', '\\rbrace'], ['\\lvert', '\\rvert'], ['\\lVert', '\\rVert'],
  ['\\langle', '\\rangle'], ['\\lfloor', '\\rfloor'], ['\\lceil', '\\rceil'],
  ['|', '|'], ['\\|', '\\|'], ['\\vert', '\\vert'], ['\\Vert', '\\Vert'],
]);
const closingFences = new Set(fencePairs.values());
const roundOrSquare = words(String.raw`( [ \lparen \lbrack`);
const stripBoundaries = words(String.raw`, ; : \colon | \mid & \\ \cr`);
const sizedFence = /^\\(?:big|Big)g?([lmr])?$/;
const tablePreamble = words('array darray subarray alignedat alignedat* alignat alignat*');
const tablePosition = words('array darray aligned alignedat gathered');
const isSpace = value => value !== undefined && /^[ \t\r\n]/.test(value);
const isTrivia = value => isSpace(value) || value?.startsWith('%');
const isDigit = value => value !== undefined && /^[0-9]$/.test(value);
const simple = (type, value) => ({ type, value });

class TexParser {
  constructor(tex) {
    this.tokens = tex.match(tokenPattern) ?? [];
    this.index = 0;
  }

  peek() { return this.tokens[this.index]; }
  take() { return this.tokens[this.index++] ?? ''; }

  argumentStart() {
    let start = this.index;
    while (isTrivia(this.tokens[start])) start++;
    return start;
  }

  // Unbraced TeX arguments consume exactly one token, even in \frac12 or \sqrt2.
  argument(mode) {
    const start = this.argumentStart();
    const open = this.tokens[start];
    const optional = mode === 'index' || mode === 'option';
    if (optional && open !== '[') return null;
    const before = this.tokens.slice(this.index, start).join('');
    this.index = start;
    if (open !== '{' && !optional) return { before, value: this.take() };
    const close = optional ? ']' : '}';
    if (mode === 'opaque' || mode === 'option') {
      let depth = 0;
      do {
        const token = this.take();
        if (token === open) depth++;
        if (token === close) depth--;
      } while (depth > 0 && this.peek() !== undefined);
      return { before, value: this.tokens.slice(start, this.index).join('') };
    }
    this.take();
    const body = this.sequence(() => this.peek() === close);
    return {
      before, open, body, close: this.peek() === close ? this.take() : '',
      compact: mode === 'compact' || mode === 'index',
    };
  }

  fence() {
    const first = this.peek();
    const size = first?.match(sizedFence);
    const role = size?.[1] ?? (first === '\\left' ? 'l' : first === '\\right' ? 'r' : first === '\\middle' ? 'm' : '');
    const sized = Boolean(size || role);
    let end = this.index + 1;
    if (sized) {
      while (isTrivia(this.tokens[end])) end++;
      if (this.tokens[end] === undefined) return null;
      end++;
    } else if (!fencePairs.has(first) && !closingFences.has(first)) {
      return null;
    }
    const symbol = this.tokens[end - 1];
    return {
      symbol, role, sized, end, pairedByLeftRight: first === '\\left',
      value: this.tokens.slice(this.index, end).join(''),
    };
  }

  fenced(fence) {
    this.index = fence.end;
    const expected = fencePairs.get(fence.symbol);
    if (fence.role === 'r' || fence.role === 'm' || (!expected && !fence.pairedByLeftRight)) {
      return [simple('boundary', fence.value)];
    }
    const stops = () => {
      const value = this.peek();
      if (value === '}' || value === '\\end') return true;
      if (fence.pairedByLeftRight) return value === '\\right';
      if (rowSeparators.has(value) || value === '\\right') return true;
      const next = this.fence();
      return next && next.role !== 'l' && next.role !== 'm'
        && (next.role === 'r' || next.symbol === expected || !fencePairs.has(next.symbol));
    };
    const body = this.sequence(stops);
    const close = this.fence();
    const matching = close?.symbol === expected;
    const interval = (fence.symbol === '(' && close?.symbol === ']' || fence.symbol === '[' && close?.symbol === ')')
      && body.some(node => node.value === ',');
    if (!(fence.pairedByLeftRight ? this.peek() === '\\right' && close : matching || interval)) {
      return [simple('boundary', fence.value), ...body];
    }
    this.index = close.end;
    return [this.affixes({
      type: 'group', open: fence.value, body, close: close.value,
      canScale: matching && !fence.sized && !close.sized,
      canStrip: matching && roundOrSquare.has(fence.symbol) && !body.some(node => stripBoundaries.has(node.value)),
    })];
  }

  environment() {
    const start = this.index;
    this.take();
    const name = this.argument('opaque').value;
    const environment = name.slice(1, -1);
    if (tablePosition.has(environment)) this.argument('option');
    if (tablePreamble.has(environment)) this.argument('opaque');
    const open = this.tokens.slice(start, this.index).join('');
    const body = this.sequence(() => this.peek() === '\\end' || this.peek() === '}');
    const closing = this.index;
    if (this.peek() === '\\end') {
      this.take();
      this.argument('opaque');
    }
    return this.affixes({ type: 'environment', open, body, close: this.tokens.slice(closing, this.index).join('') });
  }

  affixes(node) {
    const affixes = [];
    while (this.peek() !== undefined) {
      const start = this.argumentStart();
      const value = this.tokens[start];
      const isScript = value === '^' || value === '_';
      if (!isScript && value !== "'" && value !== '!' && !(node.type === 'prefix' && limitModifiers.has(value))) break;
      const before = this.tokens.slice(this.index, start).join('');
      this.index = start + 1;
      affixes.push({ before, value, argument: isScript ? this.argument('compact') : null });
    }
    if (affixes.length) node.affixes = affixes;
    return node;
  }

  sequence(stop = () => false) {
    const nodes = [];
    while (this.peek() !== undefined && !stop()) {
      const value = this.peek();
      if (value === '{') {
        const { open, body, close } = this.argument('math');
        nodes.push(this.affixes({ type: 'group', open, body, close }));
        continue;
      }
      const fence = this.fence();
      if (fence) {
        nodes.push(...this.fenced(fence));
        continue;
      }
      if (value === '\\begin') {
        nodes.push(this.environment());
        continue;
      }
      this.take();
      if (isTrivia(value)) {
        nodes.push(simple('space', value));
        continue;
      }
      if (value === '/') {
        nodes.push(simple('slash', value));
        continue;
      }
      if (multiplication.has(value)) {
        nodes.push(simple('product', value));
        continue;
      }
      const args = argumentModes.get(value);
      const isBoundary = relations.has(value) || separators.has(value)
        || rowSeparators.has(value) || textCommands.has(value) || value === '\\not'
        || value === '}' || value === '\\end' || value === '\\right' || value === '\\left'
        || value === '.' && !isDigit(this.peek()) || /^\\[ \t\r\n]/.test(value);
      const isPrefix = integrals.has(value) || prefixOperators.has(value);
      const type = isBoundary ? 'boundary' : isPrefix ? 'prefix' : 'atom';
      const node = simple(type, value);
      if (args) {
        if (value === '\\operatorname' && this.peek() === '*') node.star = this.take();
        node.args = args.map(mode => this.argument(mode)).filter(Boolean);
      }
      if (value === '\\\\' && this.peek() === '[') node.args = [this.argument('option')];
      nodes.push(rowSeparators.has(value) ? node : this.affixes(node));
    }
    return nodes;
  }
}

const isFactor = node => node && (node.type === 'atom' || node.type === 'group'
  || node.type === 'fraction' || node.type === 'environment');
const isGap = node => node?.type === 'space';

function numeratorStart(nodes) {
  let index = nodes.length - 1;
  while (isGap(nodes[index])) index--;
  if (!isFactor(nodes[index])) return -1;
  while (index >= 0 && (isFactor(nodes[index]) || isGap(nodes[index]) || nodes[index].type === 'product')) index--;
  index++;
  while (!isFactor(nodes[index])) index++;
  return index;
}

function integralInTerm(nodes, from) {
  for (let index = from - 1; index >= 0; index--) {
    const node = nodes[index];
    if (integrals.has(node.value)) return true;
    if (node.type === 'boundary' && (relations.has(node.value) || '=<>;,'.includes(node.value))) return false;
  }
  return false;
}

function isDifferential(nodes, index) {
  const node = nodes[index];
  if (node?.value !== 'd' || node.affixes || !/^[a-zA-Z]$/.test(nodes[index + 1]?.value ?? '')) return false;
  const next = nodes[index + 2];
  return !isFactor(next) || isDifferential(nodes, index + 2);
}

function denominatorEnd(nodes, start, inIntegral) {
  let index = start;
  const sign = nodes[index]?.value;
  if (sign === '+' || sign === '-' || sign === '−') {
    index++;
    while (isGap(nodes[index])) index++;
  }
  if (!isFactor(nodes[index])) return -1;
  // A leading explicit group finishes the divisor. In (a)/(b)c, c stays outside.
  if (nodes[index].type === 'group') return index + 1;
  index++;
  let end = index;
  while (index < nodes.length) {
    if (isGap(nodes[index])) {
      index++;
      continue;
    }
    if (!isFactor(nodes[index]) || inIntegral && isDifferential(nodes, index)) break;
    end = ++index;
  }
  return end;
}

function stackDivisions(nodes) {
  const result = [];
  for (let index = 0; index < nodes.length; index++) {
    const node = nodes[index];
    if (node.type !== 'slash') {
      result.push(node);
      continue;
    }
    const from = numeratorStart(result);
    let start = index + 1;
    while (isGap(nodes[start])) start++;
    const end = from === -1 ? -1 : denominatorEnd(nodes, start, integralInTerm(result, from));
    if (end === -1) {
      result.push(node);
      continue;
    }
    const numerator = result.splice(from);
    while (isGap(numerator.at(-1)) && isSpace(numerator.at(-1).value)) numerator.pop();
    const denominator = nodes.slice(index + 1, end);
    while (isGap(denominator[0]) && isSpace(denominator[0].value)) denominator.shift();
    result.push({ type: 'fraction', numerator, denominator });
    index = end - 1;
  }
  return result;
}

function renderArgument(argument, context) {
  if (!argument.body) return argument.before + (inequalities.get(argument.value) ?? argument.value);
  const style = argument.compact ? { ...context, compact: true } : context;
  return argument.before + argument.open + renderSequence(argument.body, style).tex + argument.close;
}

function renderOperand(nodes, context) {
  const [first] = nodes;
  const content = nodes.length === 1 && first.canStrip && !first.affixes ? first.body : nodes;
  return renderSequence(content, { ...context, compact: true }).tex;
}

function renderNode(node, context) {
  const { type, value, affixes = [] } = node;
  let tex;
  let tall = false;
  let startsDisplay = false;
  if (type === 'fraction') {
    tall = !context.compact;
    const command = tall ? '\\dfrac' : '\\frac';
    tex = command + '{' + renderOperand(node.numerator, context) + '}{' + renderOperand(node.denominator, context) + '}';
  } else if (type === 'environment' || type === 'group') {
    const style = type === 'environment' ? { ...context, inEnvironment: true } : context;
    const body = renderSequence(node.body, style);
    const scale = node.canScale && body.tall && !node.body.some(child => rowSeparators.has(child.value));
    const open = scale ? '\\left' + node.open : node.open;
    const close = scale ? '\\right' + node.close : node.close;
    tex = open + body.tex + close;
    tall = node.open === '{' && body.tall;
  } else {
    tex = inequalities.get(value) ?? value;
    if (value === '\\frac' || value === '\\dfrac') {
      tall = !context.compact;
      tex = tall ? '\\dfrac' : '\\frac';
    }
    if (type === 'prefix' && !context.compact) {
      if (integrals.has(value) && !context.inEnvironment) {
        startsDisplay = !context.displayMode;
        tall = true;
        if (startsDisplay) tex = '\\displaystyle' + tex;
      }
      if ((value === '\\lim' || value === '\\sum') && affixes.some(item => item.value === '_')
          && !affixes.some(item => limitModifiers.has(item.value))) tex += '\\limits';
    }
    if (node.star) tex += node.star;
    if (node.args) tex += node.args.map(argument => renderArgument(argument, context)).join('');
  }
  for (const { before, value: affix, argument } of affixes) {
    tex += before + affix;
    if (argument) tex += renderArgument(argument, context);
  }
  return { tex, tall, startsDisplay };
}

function renderSequence(nodes, context) {
  let tex = '';
  let tall = false;
  let style = context;
  for (const node of stackDivisions(nodes)) {
    const rendered = renderNode(node, style);
    tex += rendered.tex;
    tall ||= rendered.tall;
    if (rendered.startsDisplay || node.value === '\\displaystyle') style = { ...style, displayMode: true };
    if (node.value === '\\textstyle') style = { ...style, displayMode: false };
    if (node.value === '\\scriptstyle' || node.value === '\\scriptscriptstyle') {
      style = { ...style, compact: true, displayMode: false };
    }
  }
  return { tex, tall };
}

export function formatHandwrittenTex(rawTex, { displayMode = false } = {}) {
  const parser = new TexParser(rawTex);
  return renderSequence(parser.sequence(), { displayMode, compact: false, inEnvironment: false }).tex;
}

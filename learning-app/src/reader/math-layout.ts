const inlineFormula = '.katex:not(.katex-display .katex)';
const readingBlock = 'p, li, td, th, h1, h2, h3, h4, h5, div.source-html, .tutor-quiz-option > span, .tutor-reply';

function contentWidth(block: HTMLElement) {
  const style = getComputedStyle(block);
  return block.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
}

/** KaTeX wraps between atoms. Give an atom wider than the whole line its own display row. */
export function observeWideMath(root: HTMLElement) {
  const formulas = Array.from(root.querySelectorAll<HTMLElement>(inlineFormula), formula => ({
    formula,
    block: formula.closest<HTMLElement>(readingBlock) ?? root.parentElement ?? root,
    atoms: Array.from(formula.querySelectorAll<HTMLElement>('.katex-html > .katex-base')),
    display: undefined as HTMLElement | undefined,
  }));
  if (!formulas.length) return;

  function update() {
    if (window.matchMedia('print').matches) return;
    const widths = new Map<HTMLElement, number>();
    const measured = formulas.map(entry => {
      if (!widths.has(entry.block)) widths.set(entry.block, contentWidth(entry.block));
      const width = widths.get(entry.block) ?? 0;
      const oversized = width > 0 && entry.atoms.some(atom => atom.offsetWidth > width + 1);
      return { entry, width, oversized };
    });

    for (const { entry, width, oversized } of measured) {
      if (oversized && !entry.display) {
        const row = document.createElement('span');
        row.className = 'math-scroll';
        row.tabIndex = 0;
        row.setAttribute('role', 'region');
        row.setAttribute('aria-label', '可横向滚动的公式');
        const display = document.createElement('span');
        display.className = 'katex-display';
        entry.formula.replaceWith(row);
        row.append(display);
        display.append(entry.formula);
        entry.display = row;
      } else if (width > 0 && !oversized && entry.display) {
        entry.display.replaceWith(entry.formula);
        entry.display = undefined;
      }
    }
  }

  let frame = 0;
  const observer = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(update);
  });
  for (const block of new Set(formulas.map(entry => entry.block))) observer.observe(block);
  update();
  let active = true;
  void document.fonts.ready.then(() => { if (active) update(); });
  return () => {
    active = false;
    observer.disconnect();
    cancelAnimationFrame(frame);
    for (const { formula, display } of formulas) display?.replaceWith(formula);
  };
}

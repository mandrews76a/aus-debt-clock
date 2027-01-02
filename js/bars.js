// Horizontal bars, used on most pages.
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};

/** Horizontal bars. rows: [{ label, value, text, isAustralia, isGroup }]; value null = no figure. isDebt: this is debt; isPart: a past forecast or a part of a debt (lighter). full: the value that fills the bar (default: the largest); room: space kept for the text. */
export function bars(box, rows, { full = null, room = '6rem' } = {}) {
  const span = full ?? Math.max(1e-9, ...rows.filter((r) => r.value != null).map((r) => Math.abs(r.value)));
  box.replaceChildren(...rows.map((r) => {
    const area = el('div', { className: 'area' });
    if (r.value != null) {
      const b = el('div', { className: `b${r.value < 0 ? ' neg' : ''}` });
      b.style.width = `calc((100% - ${room}) * ${(Math.abs(r.value) / span).toFixed(4)})`;
      b.setAttribute('aria-hidden', 'true');
      area.append(b);
    }
    area.append(el('span', { className: 'v', textContent: r.text }));
    return el('div', { className: `bar${r.isAustralia ? ' au' : ''}${r.isGroup ? ' group' : ''}${r.isDebt ? ' debt' : ''}${r.isPart ? ' part' : ''}${r.value == null ? ' none' : ''}` }, el('span', { className: 'lbl', textContent: r.label }), area);
  }));
}

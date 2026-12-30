// Country picker shared by the Housing page tools: quick buttons, a search for every other
// economy (under "More options"), and chips for what is chosen. Australia is always shown.
import { toggle, nameOf } from './housing.js';
import { initCombo } from './combo.js';
import { flag } from './compare.js';

const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};

/**
 * housing: data/housing.json, or anything with the same { countries, groups }. els: { quick, chips, input, list, error, more }.
 * get() returns the current selection; set(selection) stores it and re-renders the tool,
 * which then calls render(). Returns { render, label }.
 */
export function initPicker({ housing, quick, labels, els, idPrefix, get, set, euroNote = 'BIS figure; not the EU' }) {
  const label = (c) => labels[c] || (c === 'XM' ? 'Euro area' : nameOf(housing, c));
  for (const code of quick) {
    if (!housing.groups[code] && !housing.countries[code]) continue;
    const b = el('button', { type: 'button', className: 'btn', textContent: labels[code] || code });
    b.dataset.code = code;
    b.addEventListener('click', () => choose(code));
    els.quick.append(b);
  }
  const items = Object.entries(housing.countries)
    .filter(([c]) => c !== 'AU' && !quick.includes(c))
    .map(([c, x]) => ({ code: c, name: x.name, label: c === 'XM' ? `Euro area (${euroNote})` : `${flag(c)} ${x.name}`.trim() }))
    .sort((a, b) => a.name.localeCompare(b.name));
  initCombo({ input: els.input, list: els.list, items, isSelected: (c) => get().includes(c), onChoose: choose, idPrefix });
  if (get().some((c) => !quick.includes(c))) els.more.open = true;

  function choose(code) {
    const r = toggle(get(), code);
    els.error.textContent = r.error || '';
    set(r.selected);
  }

  function render() {
    const selected = get();
    for (const b of els.quick.children) b.setAttribute('aria-pressed', String(selected.includes(b.dataset.code)));
    const chip = (c) => {
      const li = el('li', { className: `chip${c === 'AU' ? ' au' : ''}` }, `${c === 'AU' ? `${flag('AU')} Australia` : label(c)}`);
      if (c === 'AU') li.append(' (always shown)');
      else {
        const x = el('button', { type: 'button', textContent: '✕' });
        x.setAttribute('aria-label', `Remove ${label(c)}`);
        x.addEventListener('click', () => choose(c));
        li.append(x);
      }
      return li;
    };
    els.chips.replaceChildren(chip('AU'), ...selected.map(chip));
  }
  return { render, label };
}

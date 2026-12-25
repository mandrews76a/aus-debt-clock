// Searchable country picker (ARIA combobox), shared by the World and Housing pages.
// Works by keyboard (arrows, Enter, Escape), mouse and touch.
const el = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * items: [{ code, label }] (label shown and searched); isSelected(code) adds a tick;
 * onChoose(code) is called when one is picked. idPrefix keeps option ids unique on the page.
 */
export function initCombo({ input, list, items, isSelected = () => false, onChoose, idPrefix = 'opt' }) {
  let active = -1;
  let matches = [];
  const closeList = () => {
    list.hidden = true;
    input.setAttribute('aria-expanded', 'false');
    input.removeAttribute('aria-activedescendant');
    active = -1;
  };
  const openList = () => {
    const q = norm(input.value.trim());
    matches = items.filter((c) => !q || norm(c.label).includes(q)).slice(0, 50);
    list.replaceChildren(
      ...(matches.length
        ? matches.map((c, i) => {
            const li = el('li', { id: `${idPrefix}-${c.code}`, textContent: c.label });
            li.setAttribute('role', 'option');
            li.setAttribute('aria-selected', String(i === active));
            if (isSelected(c.code)) li.append(' ✓');
            li.addEventListener('mousedown', (e) => {
              e.preventDefault();
              choose(i);
            });
            return li;
          })
        : [el('li', { className: 'disabled', textContent: 'No matching country' })]),
    );
    list.hidden = false;
    input.setAttribute('aria-expanded', 'true');
  };
  const highlight = (i) => {
    active = Math.max(0, Math.min(matches.length - 1, i));
    [...list.children].forEach((li, j) => li.setAttribute('aria-selected', String(j === active)));
    const li = list.children[active];
    if (li) {
      input.setAttribute('aria-activedescendant', li.id);
      li.scrollIntoView({ block: 'nearest' });
    }
  };
  const choose = (i) => {
    const c = matches[i];
    if (!c) return;
    onChoose(c.code);
    input.value = '';
    closeList();
  };
  input.addEventListener('input', () => {
    active = -1;
    openList();
  });
  input.addEventListener('focus', openList);
  input.addEventListener('blur', () => setTimeout(closeList, 100));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (list.hidden) openList();
      highlight(active + 1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      highlight(active - 1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(active >= 0 ? active : 0);
    } else if (e.key === 'Escape') {
      closeList();
    }
  });
}

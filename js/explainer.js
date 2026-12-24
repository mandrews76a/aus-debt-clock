// Shared explainer component: a one-sentence version that is always visible, and a small
// info button ("What is net debt?") that opens the full version in place. A real <button>
// with aria-expanded and a 44px touch area, so it works by mouse, touch and keyboard.
// Each explainer is stored once, in data/explainers.json, and used on its page and on Explained.

export const SECTION_KEYS = ['what', 'contains', 'goodFor', 'notTell', 'risesFalls'];
export const MAX_WORDS = 120;

/** Resolve officialFrom ("file:key") against the loaded data files. */
export function resolveExplainer(item, data = {}) {
  if (!item) return null;
  let official = item.official || null;
  if (!official && item.officialFrom) {
    const [file, key] = item.officialFrom.split(':');
    const d = data[file];
    if (file === 'states' && d) official = { text: d.basis, source: 'Each state and territory budget (see Sources)', url: 'explained.html#sources' };
    else {
      const f = d?.figures?.[key] || d?.[key];
      if (f?.definition) official = { text: f.definition, source: f.source, url: f.sourceUrl };
    }
  }
  return { ...item, official };
}

export const countWords = (s) => (String(s || '').match(/[\p{L}\p{N}][\p{L}\p{N}'’.,%$-]*/gu) || []).length;

/** Words in the expanded version (all sections plus the official definition, or a question's paragraphs). */
export function expandedWords(resolved) {
  if (resolved.body) return resolved.body.reduce((n, p) => n + countWords(p), 0);
  return SECTION_KEYS.reduce((n, k) => n + countWords(resolved[k]), 0) + countWords(resolved.official?.text);
}

/** The info button's accessible name: "What is net debt?" (question titles are used as they are). */
export function askName(title) {
  const t = String(title || '').trim();
  if (t.endsWith('?')) return t;
  return `What is ${/^[A-Z][a-z]/.test(t) ? t[0].toLowerCase() + t.slice(1) : t}?`;
}

let counter = 0;
const make = (tag, props = {}, ...kids) => {
  const e = document.createElement(tag);
  Object.assign(e, props);
  e.append(...kids);
  return e;
};

/** The full explanation: the five sections and the official definition, or a question's paragraphs. */
function fullBody(item, H) {
  const out = [];
  if (item.body) {
    for (const t of item.body) out.push(make('p', { textContent: t }));
    if (item.link) out.push(make('p', { className: 'small-note' }, 'Source: ', make('a', { href: item.link.url, textContent: item.link.text })));
    return out;
  }
  const dl = make('dl');
  for (const k of SECTION_KEYS) dl.append(make('dt', { textContent: H[k] }), make('dd', { textContent: item[k] }));
  const dd = make('dd');
  if (item.official) dd.append(make('q', { textContent: item.official.text }), ' (', make('a', { href: item.official.url, textContent: item.official.source }), ')');
  else dd.textContent = 'Not available.';
  dl.append(make('dt', { textContent: H.official }), dd);
  out.push(dl);
  return out;
}

/**
 * Render explainer `key` into `host`: the one-sentence version, always visible, and a small
 * info button that opens the full version in place, with a link to its entry on the Explained page.
 * The button sits beside the term: inside the element named by host.dataset.term if there is one,
 * otherwise at the end of the sentence. With host.dataset.mode === 'full' (the Explained page) the
 * full version is shown open, with no button.
 */
export function renderExplainer(host, key, store, data) {
  const item = resolveExplainer(store?.items?.[key], data);
  host.classList.add('explainer');
  if (!item) {
    host.replaceChildren(make('p', { className: 'unavailable', textContent: 'Explanation unavailable.' }));
    return;
  }
  const short = make('p', { className: 'ex-short', textContent: item.short });
  if (host.dataset.mode === 'full') {
    host.replaceChildren(short, make('div', { className: 'ex-body ex-open' }, ...fullBody(item, store.headings)));
    return;
  }
  const id = `ex-${key}-${++counter}`;
  const btn = make('button', { type: 'button', className: 'info-btn' });
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', id);
  btn.setAttribute('aria-label', askName(item.title));
  btn.dataset.key = key;
  btn.append(make('span', { className: 'info-i', textContent: 'i' }));
  btn.firstChild.setAttribute('aria-hidden', 'true');
  const more = make('p', { className: 'ex-more' }, make('a', { href: `explained.html#term-${key}`, textContent: `${item.title} in Explained` }));
  const body = make('div', { id, className: 'ex-body', hidden: true }, ...fullBody(item, store.headings), more);
  wire(btn, body);
  const term = host.dataset.term && document.getElementById(host.dataset.term);
  if (term) {
    term.querySelector('.info-btn')?.remove();
    term.append(' ', btn);
    host.replaceChildren(short, body);
  } else {
    short.append(' ', btn);
    host.replaceChildren(short, body);
  }
}

export function wire(btn, body) {
  btn.addEventListener('click', () => {
    const open = btn.getAttribute('aria-expanded') !== 'true';
    btn.setAttribute('aria-expanded', String(open));
    body.hidden = !open;
  });
}

/** Render every [data-explainer] element under root. */
export function renderAllExplainers(root, store, data) {
  for (const host of root.querySelectorAll('[data-explainer]')) renderExplainer(host, host.dataset.explainer, store, data);
}

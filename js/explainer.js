// Shared explainer component: a one-sentence version that is always visible, and a
// "What does this mean?" button that expands the full version. A real <button> with
// aria-expanded, so it works by mouse, touch and keyboard (never only on hover).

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

let counter = 0;
/** Render explainer `key` into element `host`. */
export function renderExplainer(host, key, store, data) {
  const item = resolveExplainer(store?.items?.[key], data);
  host.classList.add('explainer');
  if (!item) {
    host.replaceChildren(Object.assign(document.createElement('p'), { className: 'unavailable', textContent: 'Explanation unavailable.' }));
    return;
  }
  const H = store.headings;
  const id = `ex-${key}-${++counter}`;
  const short = document.createElement('p');
  short.className = 'ex-short';
  short.textContent = item.short;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ex-btn';
  btn.setAttribute('aria-expanded', 'false');
  btn.setAttribute('aria-controls', id);
  btn.append('What does this mean?');
  const hidden = document.createElement('span');
  hidden.className = 'visually-hidden';
  hidden.textContent = ` (${item.title})`;
  btn.append(hidden);
  const body = document.createElement('div');
  body.id = id;
  body.className = 'ex-body';
  body.hidden = true;
  if (item.body) {
    // Question-style explainer: short paragraphs and an optional source link.
    for (const t of item.body) body.append(Object.assign(document.createElement('p'), { textContent: t }));
    if (item.link) {
      const p = document.createElement('p');
      p.className = 'small-note';
      p.append('Source: ', Object.assign(document.createElement('a'), { href: item.link.url, textContent: item.link.text }));
      body.append(p);
    }
    wire(btn, body);
    host.replaceChildren(short, btn, body);
    return;
  }
  const dl = document.createElement('dl');
  for (const k of SECTION_KEYS) {
    const dt = document.createElement('dt');
    dt.textContent = H[k];
    const dd = document.createElement('dd');
    dd.textContent = item[k];
    dl.append(dt, dd);
  }
  const dt = document.createElement('dt');
  dt.textContent = H.official;
  const dd = document.createElement('dd');
  if (item.official) {
    const q = document.createElement('q');
    q.textContent = item.official.text;
    const a = document.createElement('a');
    a.href = item.official.url;
    a.textContent = item.official.source;
    dd.append(q, ' ', '(', a, ')');
  } else dd.textContent = 'Not available.';
  dl.append(dt, dd);
  body.append(dl);
  wire(btn, body);
  host.replaceChildren(short, btn, body);
}

function wire(btn, body) {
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

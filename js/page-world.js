// World: compare Australia with other countries (IMF, all levels of government).
import { loadData } from './data.js';
import { initCompare } from './compare-ui.js';
import { otherToolLink } from './legacy.js';
import { defaultYear } from './compare.js';

// Read before the comparison rewrites the address with only its own settings.
const search = location.search;
const d = await loadData(['imf', 'fx', 'federal']);
const other = otherToolLink(search, 'world', { defaultYear: d.imf ? defaultYear(d.imf, 'debt') : null });
if (other) {
  const p = document.getElementById('other-tool');
  const a = Object.assign(document.createElement('a'), { href: other.href, textContent: other.action });
  p.append(`${other.text} `, a, '.');
  p.hidden = false;
}
initCompare({ imf: d.imf, fx: d.fx, federal: d.federal });

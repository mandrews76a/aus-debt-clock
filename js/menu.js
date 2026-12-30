// The "Economy" / "More" list in the menu opens by itself (it is a <details>). This closes it when
// the reader clicks elsewhere, moves the keyboard focus out of it, or presses Escape.
const list = document.querySelector('.nav-group details');
if (list) {
  const inside = (t) => t instanceof Node && list.contains(t);
  document.addEventListener('pointerdown', (e) => { if (!inside(e.target)) list.open = false; });
  list.addEventListener('focusout', (e) => { if (e.relatedTarget && !inside(e.relatedTarget)) list.open = false; });
  list.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !list.open) return;
    list.open = false;
    list.querySelector('summary').focus();
  });
}

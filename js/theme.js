// The light and dark themes. With no choice stored, the page follows the device setting. The button
// switches to the other theme; choosing the one the device already uses goes back to following it.
// A short script in <head> applies a stored choice before the page is drawn (scripts/build-pages.mjs).
export const BAR = { light: '#f8fafc', dark: '#020617' }; // browser bar colours, the same as --bg

/** The theme shown, given the stored choice and whether the device asks for light. */
export const shownTheme = (stored, deviceLight) => (stored === 'light' || stored === 'dark' ? stored : deviceLight ? 'light' : 'dark');

/** After pressing the button: the theme to show, and the choice to store (null = follow the device). */
export function nextTheme(stored, deviceLight) {
  const theme = shownTheme(stored, deviceLight) === 'light' ? 'dark' : 'light';
  return { theme, stored: theme === (deviceLight ? 'light' : 'dark') ? null : theme };
}

/** Runs in the page. storage may be blocked by the browser: the button then works for this page only. */
export function initTheme(doc = document, win = window) {
  const button = doc.getElementById('theme-btn');
  if (!button) return;
  const root = doc.documentElement;
  const device = win.matchMedia('(prefers-color-scheme: light)');
  const show = () => {
    const theme = shownTheme(root.dataset.theme, device.matches);
    const label = `Switch to the ${theme === 'light' ? 'dark' : 'light'} theme`;
    button.setAttribute('aria-label', label);
    button.title = label;
    for (const m of doc.querySelectorAll('meta[name="theme-color"]')) m.content = BAR[theme];
  };
  button.addEventListener('click', () => {
    const next = nextTheme(root.dataset.theme, device.matches);
    if (next.stored) root.dataset.theme = next.stored;
    else delete root.dataset.theme;
    try {
      if (next.stored) win.localStorage.setItem('theme', next.stored);
      else win.localStorage.removeItem('theme');
    } catch { /* storage blocked */ }
    show();
  });
  device.addEventListener('change', show);
  // Another tab changed the theme.
  win.addEventListener('storage', (e) => {
    if (e.key !== 'theme' && e.key !== null) return;
    if (e.newValue === 'light' || e.newValue === 'dark') root.dataset.theme = e.newValue;
    else delete root.dataset.theme;
    show();
  });
  button.hidden = false;
  show();
}

if (typeof document !== 'undefined') initTheme();

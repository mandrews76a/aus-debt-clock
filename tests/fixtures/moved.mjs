// Ids from the old single page that are not on any new page, and why. Shared by
// tests/pages.test.mjs and tests/tools/inventory.mjs.
export const MOVED_OR_RETIRED = {
  'explain-heading': 'The old "Explainers" card was split: its questions are under Explained > Common questions and "Is this level of debt a problem?" has its own section (#problem).',
  'gross-heading': 'Kept on Debt; Home has its own heading "How much do we owe?".',
  'compare-heading': 'World opens with a generated finding (#compare-finding) in its place.',
  'money-heading': 'Money supply opens with a generated finding (#money-finding) in its place.',
  'prices-heading': 'The inflation tool opens with its verdict (#pr-verdict-head), now the section heading.',
  'money-explainers': 'Only the selected measure\'s explainer stays on Money & prices (#mh-explainer); every Australian measure is under Explained (#words-money).',
  'country-explainers': 'Each country\'s measure is explained under Explained (#words-money-world), linked from the comparison\'s Details.',
  'generic-explainers': '"The Ms in general" (M2, M3) is under Explained (#words-money-world).',
  'pr-explainers': 'Inflation, correlation, delay and the pandemic years have info buttons beside them; all seven are under Explained (#words-prices).',
};

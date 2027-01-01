// "What does this mean for me?": an illustrative share, calculated in the browser.
// Nothing is stored or sent anywhere.
//
//   federal share = your income tax and Medicare levy / all personal income tax the government expects that year
//   state share   = state net debt / state population, because states do not charge income tax
// The federal total includes the Medicare levy, so the levy is counted for the person too.
// Both debts are NET debt at 30 June 2027, so they are measured the same way.

/** Income tax and Medicare levy for a year's taxable income. rules = data/personal-tax.json. */
export function incomeTax(income, { brackets, lowIncomeOffset, medicareLevy }) {
  // The part of the income between one threshold and the next, times its rate.
  const sliced = (steps) => steps.reduce((sum, { over, rate }, i) => sum + Math.max(0, Math.min(income, steps[i + 1]?.over ?? Infinity) - over) * rate, 0);
  const offset = Math.max(0, lowIncomeOffset.max - sliced(lowIncomeOffset.reductions));
  const levy = Math.max(0, Math.min(income * medicareLevy.rate, (income - medicareLevy.threshold) * medicareLevy.phaseInRate));
  return Math.max(0, sliced(brackets) - offset) + levy;
}

/** receipts = data/budget.json "receipts". Its estimate year must match the year of the tax rules. */
export function personalShare(income, stateCode, { federal, states, pop, rules, receipts }) {
  if (!(income > 0) || !Number.isFinite(income)) return { error: 'Enter an annual taxable income above $0.' };
  const F = federal.figures;
  const allTax = receipts?.items.find((x) => x.key === 'personal')?.estimate * 1e6;
  const st = states.states.find((s) => s.code === stateCode);
  if (!(allTax > 0) || !st || receipts.estimateYear !== rules?.year) return { error: 'Data unavailable.' };

  const tax = incomeTax(income, rules);
  const fraction = tax / allTax;
  const people = pop.states[stateCode]?.population;
  return {
    tax,
    federalShareFraction: fraction,
    interest: F.interestAgs?.value != null ? fraction * F.interestAgs.value : null,
    federalNetDebt: F.netDebtForecast?.value != null ? fraction * F.netDebtForecast.value : null,
    stateName: st.name,
    stateNetDebt: st.netDebt != null && people > 0 ? st.netDebt / people : null,
  };
}

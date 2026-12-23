// "What does this mean for me?": an illustrative share, calculated in the browser.
// Nothing is stored or sent anywhere.
//
// Assumption: debt and interest are shared in proportion to taxable income.
//   federal share = your income / taxable income of all individuals in Australia
//   state share   = your income / taxable income of all individuals in your state
// Both debts are NET debt at 30 June 2027, so they are measured the same way.

export function personalShare(income, stateCode, { federal, states, pop }) {
  if (!(income > 0) || !Number.isFinite(income)) return { error: 'Enter an annual taxable income above $0.' };
  const F = federal.figures;
  const nationalIncome = pop.taxableIncome?.value;
  const st = states.states.find((s) => s.code === stateCode);
  const stateIncome = pop.states[stateCode]?.taxableIncome;
  if (!nationalIncome || !st) return { error: 'Data unavailable.' };

  const fedShare = income / nationalIncome;
  const out = {
    federalShareFraction: fedShare,
    interest: F.interestAgs?.value != null ? fedShare * F.interestAgs.value : null,
    federalNetDebt: F.netDebtForecast?.value != null ? fedShare * F.netDebtForecast.value : null,
    stateName: st.name,
    stateNetDebt: null,
    stateShareFraction: null,
  };
  if (st.netDebt != null && stateIncome) {
    out.stateShareFraction = income / stateIncome;
    out.stateNetDebt = out.stateShareFraction * st.netDebt;
  }
  out.totalNetDebt = out.federalNetDebt != null && out.stateNetDebt != null ? out.federalNetDebt + out.stateNetDebt : null;
  return out;
}

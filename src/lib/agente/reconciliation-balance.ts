export type ReconciliationBalanceStatus = "positive" | "negative" | "balanced";

export function reconciliationDifference(initial: number, final: number): number {
  return Math.round((final - initial) * 100) / 100;
}

export function reconciliationBalanceStatus(difference: number): ReconciliationBalanceStatus {
  if (difference > 0) return "positive";
  if (difference < 0) return "negative";
  return "balanced";
}

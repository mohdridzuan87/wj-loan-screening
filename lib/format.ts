export const rm = (v: number, dp = 0) =>
  `RM${(Number.isFinite(v) ? v : 0).toLocaleString('en-MY', { minimumFractionDigits: dp, maximumFractionDigits: dp })}`;
export const pct = (v: number, dp = 0) => `${(Number.isFinite(v) ? v : 0).toFixed(dp)}%`;

const inrFormatter = new Intl.NumberFormat('en-IN', {
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
  style: 'currency',
});

export function formatCurrency(amount) {
  const numericAmount = Number(amount);
  return inrFormatter.format(Number.isFinite(numericAmount) ? numericAmount : 0);
}

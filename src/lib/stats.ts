import type { ReceiptCurrency, ReceiptRecord } from './receipt';

export type StatsPeriod = 'week' | 'month' | 'year' | 'all';

export function calculateReceiptStats(
  receipts: ReceiptRecord[],
  period: StatsPeriod,
  currency: ReceiptCurrency,
  now = new Date(),
) {
  const today = localDateKey(now);
  const startDate = getStartDate(period, now);
  const filtered = receipts.filter((receipt) => {
    if (receipt.currency !== currency) {
      return false;
    }
    if (!startDate) {
      return true;
    }

    return receipt.date >= startDate && receipt.date <= today;
  });
  const totalSpending = filtered.reduce(
    (sum, receipt) => sum + receipt.total_amount,
    0,
  );

  return {
    total_spending: totalSpending,
    receipt_count: filtered.length,
    average_receipt_amount: filtered.length ? totalSpending / filtered.length : 0,
    spending_by_category: aggregate(
      filtered,
      (receipt) => receipt.category,
      'value',
    ),
    spending_by_shop: aggregate(
      filtered,
      (receipt) => receipt.shop_name,
      'amount',
    ),
    monthly_spending: aggregate(
      filtered,
      (receipt) => receipt.date.slice(0, 7),
      'amount',
      true,
    ).map(({ name, amount }) => ({ date: name, amount })),
    recent_receipts: [...filtered]
      .sort(
        (a, b) =>
          new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      )
      .slice(0, 5),
  };
}

// Receipt dates are calendar values. Keep the browser's local day across DST changes.
function localDateKey(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getStartDate(period: StatsPeriod, now: Date) {
  const start = new Date(now);
  switch (period) {
    case 'week':
      start.setDate(start.getDate() - 6);
      break;
    case 'month':
      start.setDate(1);
      break;
    case 'year':
      start.setMonth(0, 1);
      break;
    default:
      return null;
  }
  return localDateKey(start);
}

function aggregate(
  receipts: ReceiptRecord[],
  keyFor: (receipt: ReceiptRecord) => string,
  valueKey: 'value' | 'amount',
  ascending = false,
) {
  const totals = new Map<string, number>();
  for (const receipt of receipts) {
    const key = keyFor(receipt);
    totals.set(key, (totals.get(key) ?? 0) + receipt.total_amount);
  }

  return [...totals.entries()]
    .map(([name, value]) => ({ name, [valueKey]: value }))
    .sort((a, b) =>
      ascending
        ? a.name.localeCompare(b.name)
        : Number(b[valueKey]) - Number(a[valueKey]),
    ) as Array<{ name: string; value: number } & { amount: number }>;
}

import type { ReceiptCurrency } from './receipt';

export function formatCurrency(value: number, currency: ReceiptCurrency) {
  return new Intl.NumberFormat('th-TH', {
    style: 'currency',
    currency,
  }).format(value);
}

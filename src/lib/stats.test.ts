import { describe, expect, it } from 'vitest';
import { calculateReceiptStats } from './stats';
import type { ReceiptRecord } from './receipt';

const receipts: ReceiptRecord[] = [
  {
    id: '1',
    shop_name: 'Cafe A',
    date: '2025-05-01',
    raw_date_text: '2025-05-01',
    date_normalization: { calendar: 'gregorian', original_year: 2025, converted: false },
    items: [],
    subtotal: null,
    tax_amount: null,
    discount: null,
    service_charge: null,
    total_amount: 100,
    tax_id: null,
    category: 'food',
    currency: 'THB',
    confidence: 0.9,
    notes: '',
    warnings: [],
    evidence: [],
    reconciliation_status: 'insufficient_evidence',
    item_reconciliation: [],
    item_mismatch_count: 0,
    item_total_delta: 0,
    receipt_total_delta: 0,
    reconciliation_warnings: [
      'Unable to reconcile because no line items were extracted.',
    ],
    parse_status: 'parsed',
    created_at: '2025-05-01T08:00:00.000Z',
  },
  {
    id: '2',
    shop_name: 'Cafe A',
    date: '2025-05-02',
    raw_date_text: '2025-05-02',
    date_normalization: { calendar: 'gregorian', original_year: 2025, converted: false },
    items: [],
    subtotal: null,
    tax_amount: null,
    discount: null,
    service_charge: null,
    total_amount: 200,
    tax_id: null,
    category: 'food',
    currency: 'THB',
    confidence: 0.8,
    notes: '',
    warnings: [],
    evidence: [],
    reconciliation_status: 'insufficient_evidence',
    item_reconciliation: [],
    item_mismatch_count: 0,
    item_total_delta: 0,
    receipt_total_delta: 0,
    reconciliation_warnings: [
      'Unable to reconcile because no line items were extracted.',
    ],
    parse_status: 'parsed',
    created_at: '2025-05-02T08:00:00.000Z',
  },
];

describe('calculateReceiptStats', () => {
  it('returns the required aggregate contract', () => {
    const stats = calculateReceiptStats(receipts, 'all', 'THB', new Date('2025-06-01T00:00:00.000Z'));

    expect(stats.total_spending).toBe(300);
    expect(stats.receipt_count).toBe(2);
    expect(stats.average_receipt_amount).toBe(150);
    expect(stats.spending_by_category).toEqual([{ name: 'food', value: 300 }]);
    expect(stats.spending_by_shop).toEqual([{ name: 'Cafe A', amount: 300 }]);
    expect(stats.monthly_spending).toEqual([{ date: '2025-05', amount: 300 }]);
    expect(stats.recent_receipts).toHaveLength(2);
  });

  it('keeps totals, breakdowns, and recent receipts within the requested currency', () => {
    const usdReceipt: ReceiptRecord = {
      ...receipts[0],
      id: '3',
      currency: 'USD',
      total_amount: 10,
    };
    const mixed = [...receipts, usdReceipt];

    expect(calculateReceiptStats(mixed, 'all', 'THB')).toEqual(
      calculateReceiptStats(receipts, 'all', 'THB'),
    );
    expect(calculateReceiptStats(mixed, 'all', 'USD')).toEqual({
      total_spending: 10,
      receipt_count: 1,
      average_receipt_amount: 10,
      spending_by_category: [{ name: 'food', value: 10 }],
      spending_by_shop: [{ name: 'Cafe A', amount: 10 }],
      monthly_spending: [{ date: '2025-05', amount: 10 }],
      recent_receipts: [usdReceipt],
    });
  });
});

import { useState } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { validateAndNormalizeReceipt, type ParsedReceipt } from '@/lib/receipt';
import { ParsedReceiptReview } from './parsed-receipt-review';

const LINE_WARNING = '1 line item does not match quantity × unit price.';
const MODEL_WARNING = 'Synthetic model note: the second line is blurry.';

afterEach(cleanup);

function parse(overrides: Record<string, unknown> = {}): ParsedReceipt {
  const result = validateAndNormalizeReceipt({
    shop_name: 'Synthetic Cafe',
    date: '2025-06-13',
    items: [{ name: 'Coffee', quantity: 2, unit_price: 10, total_price: 20 }],
    total_amount: 20,
    category: 'food',
    currency: 'THB',
    confidence: 0.9,
    ...overrides,
  });
  if (!result.success) throw new Error(result.error);
  return result.data;
}

function renderReview(initial: ParsedReceipt) {
  let current = initial;
  function Harness() {
    const [receipt, setReceipt] = useState(initial);
    return (
      <ParsedReceiptReview
        receipt={receipt}
        provider="external"
        model="test-model"
        isSaving={false}
        onChange={(next) => {
          current = next;
          setReceipt(next);
        }}
        onSave={() => undefined}
        onCancel={() => undefined}
      />
    );
  }
  render(<Harness />);
  return () => current;
}

const change = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

/** The reviewed receipt must already carry exactly what saving would derive. */
function expectMatchesSaved(receipt: ParsedReceipt) {
  const saved = validateAndNormalizeReceipt(receipt);
  if (!saved.success) throw new Error(saved.error);
  for (const field of [
    'warnings',
    'model_warnings',
    'reconciliation_warnings',
    'reconciliation_status',
    'item_reconciliation',
    'item_mismatch_count',
    'item_total_delta',
    'receipt_total_delta',
    'parse_status',
  ] as const) {
    expect(receipt[field], field).toEqual(saved.data[field]);
  }
}

describe('ParsedReceiptReview warnings', () => {
  it('raises and clears computed warnings and status as amounts are edited', () => {
    const receipt = renderReview(parse());
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('parsed')).toBeInTheDocument();

    change('Item 1 total', '18');
    expect(screen.getByText(LINE_WARNING)).toBeInTheDocument();
    expect(screen.getByText('Line-item sum differs from receipt total by ฿2.00.')).toBeInTheDocument();
    expect(screen.getByText('Status: review required')).toBeInTheDocument();
    expect(screen.queryByText('parsed')).not.toBeInTheDocument();
    expectMatchesSaved(receipt());

    change('Total amount (THB)', '18');
    expect(screen.queryByText(/line-item sum differs/i)).not.toBeInTheDocument();
    expect(screen.getByText(LINE_WARNING)).toBeInTheDocument();
    expectMatchesSaved(receipt());

    change('Item 1 unit price', '9');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.getByText('parsed')).toBeInTheDocument();
    expect(receipt().warnings).toEqual([]);
    expectMatchesSaved(receipt());
  });

  it('recomputes when rows are added and removed', () => {
    const receipt = renderReview(parse());

    fireEvent.click(screen.getByRole('button', { name: 'Remove item 1' }));
    expect(screen.getByText('Unable to reconcile because no line items were extracted.')).toBeInTheDocument();
    expect(screen.getByText('Status: insufficient evidence')).toBeInTheDocument();
    expectMatchesSaved(receipt());

    fireEvent.click(screen.getByRole('button', { name: 'Add item' }));
    // The new row has no name yet, so it cannot be saved, but its amounts count.
    expect(screen.getByText('Line-item sum differs from receipt total by ฿20.00.')).toBeInTheDocument();
    change('Item 1 name', 'ชาเย็น');
    change('Item 1 unit price', '20');
    change('Item 1 total', '20');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expectMatchesSaved(receipt());
  });

  it('keeps model warnings apart from computed ones and through edits', () => {
    const receipt = renderReview(
      parse({
        items: [{ name: 'Coffee', quantity: 2, unit_price: 10, total_price: 18 }],
        total_amount: 18,
        warnings: [MODEL_WARNING],
      }),
    );
    const model = () => screen.getByText('Extraction warnings').closest<HTMLElement>('[role="alert"]')!;
    expect(within(model()).getByText(MODEL_WARNING)).toBeInTheDocument();
    expect(within(model()).queryByText(LINE_WARNING)).not.toBeInTheDocument();

    change('Item 1 unit price', '9');

    expect(within(model()).getByText(MODEL_WARNING)).toBeInTheDocument();
    expect(screen.queryByText(LINE_WARNING)).not.toBeInTheDocument();
    expect(receipt().model_warnings).toEqual([MODEL_WARNING]);
    expect(receipt().reconciliation_warnings).toEqual([]);
    expect(receipt().parse_status).toBe('review_required');
    expectMatchesSaved(receipt());
  });

  it('never keeps a stale result for an amount that cannot be reconciled', () => {
    const receipt = renderReview(parse());

    change('Total amount (THB)', '2000000000000');

    const message = 'Receipt amount exceeds the supported reconciliation bound.';
    expect(screen.getByText(message)).toBeInTheDocument();
    expect(receipt().reconciliation_status).toBe('review_required');
    expect(receipt().parse_status).toBe('review_required');
    expect(validateAndNormalizeReceipt(receipt())).toEqual({ success: false, error: message });

    change('Total amount (THB)', '20');
    expect(screen.queryByText(message)).not.toBeInTheDocument();
    expectMatchesSaved(receipt());
  });
});

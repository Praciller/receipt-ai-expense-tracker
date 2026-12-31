'use client';

import { useRef, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  RECEIPT_CATEGORIES,
  type ParsedReceipt,
  type ReceiptItem,
} from '@/lib/receipt';
import { Button } from './ui/button';

interface ParsedReceiptReviewProps {
  receipt: ParsedReceipt;
  provider: string;
  model: string;
  syntheticDemo?: boolean;
  isSaving: boolean;
  degradedMode?: boolean;
  onChange(receipt: ParsedReceipt): void;
  onSave(): void;
  onCancel(): void;
}

export function ParsedReceiptReview({
  receipt,
  provider,
  model,
  syntheticDemo = false,
  isSaving,
  degradedMode = false,
  onChange,
  onSave,
  onCancel,
}: ParsedReceiptReviewProps) {
  const reconciliationWarnings = receipt.reconciliation_warnings ?? [];
  const validationWarnings = receipt.warnings.filter(
    (warning) => !reconciliationWarnings.includes(warning),
  );

  const setField = <K extends keyof ParsedReceipt>(
    field: K,
    value: ParsedReceipt[K],
  ) => onChange({ ...receipt, [field]: value });

  // Row identity is UI state only. It must not depend on editable values, or
  // typing would remount the input, and it is never saved with the receipt.
  const [rowIds, setRowIds] = useState(() => receipt.items.map((_, index) => index));
  const nextRowId = useRef(receipt.items.length);

  const addItem = () => {
    const rowId = nextRowId.current;
    nextRowId.current += 1;
    setRowIds((ids) => [...ids, rowId]);
    setField('items', [
      ...receipt.items,
      { name: '', quantity: 1, unit_price: 0, total_price: 0 },
    ]);
  };

  const removeItem = (index: number) => {
    setRowIds((ids) => ids.filter((_, itemIndex) => itemIndex !== index));
    setField('items', receipt.items.filter((_, itemIndex) => itemIndex !== index));
  };

  const updateItem = (index: number, patch: Partial<ReceiptItem>) => {
    const items = receipt.items.map((item, itemIndex) =>
      itemIndex === index ? { ...item, ...patch } : item,
    );
    setField('items', items);
  };

  return (
    <section aria-labelledby="review-title" className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="review-title" className="text-xl font-semibold text-slate-950">
            {syntheticDemo ? 'Synthetic receipt demo' : 'Review extracted receipt'}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {syntheticDemo
              ? 'This deterministic fixture demonstrates the review workflow; it is not AI output.'
              : 'AI can misread receipts. Confirm every field before saving.'}
          </p>
          <p className="mt-2 max-w-2xl text-sm text-slate-600">
            {syntheticDemo
              ? 'No image was sent to a provider. Edits are temporary, and closing this preview discards them.'
              : 'Saving stores this receipt and image in local browser storage on this device. Live extraction already sent the image to the external provider shown below.'}
          </p>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-800">
            {syntheticDemo ? 'Synthetic fixture · no model call' : `${provider} · ${model}`}
          </span>
        </div>
      </div>

      {degradedMode && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          Provider extraction degraded or fell back. Review every field before saving.
        </p>
      )}

      {reconciliationWarnings.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">Reconciliation review signal</p>
          <p className="mt-1 text-xs uppercase tracking-wide text-amber-800">
            Status: {receipt.reconciliation_status?.replace('_', ' ') ?? 'review required'}
          </p>
          <ul className="mt-1 list-disc pl-5">
            {reconciliationWarnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}

      {validationWarnings.length > 0 && (
        <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
          <p className="font-semibold">Validation warnings</p>
          <ul className="mt-1 list-disc pl-5">
            {validationWarnings.map((warning) => <li key={warning}>{warning}</li>)}
          </ul>
        </div>
      )}

      <section aria-labelledby="source-evidence-title" className="rounded-lg border border-slate-200 bg-slate-50 p-4">
        <h3 id="source-evidence-title" className="font-semibold text-slate-900">
          {syntheticDemo ? 'Fixed sample evidence' : 'Source evidence'}
        </h3>
        {receipt.evidence.length > 0 ? (
          <ul className="mt-2 space-y-2 text-sm text-slate-700">
            {receipt.evidence.map((evidence, index) => (
              <li key={`${evidence.field}-${index}`}>
                <span className="font-medium">{evidence.field.replaceAll('_', ' ')}:</span>{' '}
                <q>{evidence.text}</q>
              </li>
            ))}
          </ul>
        ) : (
          <p role="status" className="mt-2 text-sm text-amber-900">
            {syntheticDemo
              ? 'This fixture has no sample evidence text. Its fields are fixed demonstration data.'
              : 'No source text evidence was returned. Compare the extracted fields with the original image before saving.'}
          </p>
        )}
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Shop name">
          <input
            value={receipt.shop_name}
            onChange={(event) => setField('shop_name', event.target.value)}
            required
            className="field"
          />
        </Field>
        <Field label="Receipt date">
          <input
            type="date"
            value={receipt.date}
            onChange={(event) => setField('date', event.target.value)}
            required
            className="field"
          />
        </Field>
        <Field label={`Total amount (${receipt.currency})`}>
          <input
            type="number"
            min="0"
            step="0.01"
            value={receipt.total_amount}
            onChange={(event) =>
              setField('total_amount', Number(event.target.value))
            }
            required
            className="field"
          />
        </Field>
        <Field label="Currency">
          <select value={receipt.currency} onChange={(event) => setField('currency', event.target.value as ParsedReceipt['currency'])} className="field">
            {['THB', 'USD', 'EUR', 'GBP', 'SGD', 'JPY'].map((currency) => <option key={currency}>{currency}</option>)}
          </select>
        </Field>
        {(['subtotal', 'tax_amount', 'discount', 'service_charge'] as const).map((field) => (
          <Field key={field} label={field.replace('_', ' ')}>
            <input
              type="number"
              min="0"
              step="0.01"
              value={receipt[field] ?? ''}
              onChange={(event) => setField(field, event.target.value === '' ? null : Number(event.target.value))}
              className="field"
            />
          </Field>
        ))}
        <Field label="Tax ID">
          <input
            value={receipt.tax_id ?? ''}
            onChange={(event) =>
              setField('tax_id', event.target.value.trim() || null)
            }
            className="field"
          />
        </Field>
        <Field label="Category">
          <select
            value={receipt.category}
            onChange={(event) =>
              setField(
                'category',
                event.target.value as ParsedReceipt['category'],
              )
            }
            className="field capitalize"
          >
            {RECEIPT_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </select>
        </Field>
        {!syntheticDemo && (
          <Field label="Confidence">
            <div className="field flex items-center justify-between bg-slate-50">
              <span>{Math.round(receipt.confidence * 100)}%</span>
              <span className="text-xs capitalize text-slate-500">
                {receipt.parse_status.replace('_', ' ')}
              </span>
            </div>
          </Field>
        )}
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold text-slate-900">Line items</h3>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={addItem}
          >
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Add item
          </Button>
        </div>
        {receipt.items.length === 0 ? (
          <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-600">
            No line items were readable. Shop and total are still available for
            review.
          </p>
        ) : (
          <div className="space-y-3">
            {receipt.items.map((item, index) => (
              <div
                key={rowIds[index]}
                className="grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-[minmax(0,1fr)_80px_110px_110px_44px]"
              >
                <input
                  aria-label={`Item ${index + 1} name`}
                  value={item.name}
                  onChange={(event) =>
                    updateItem(index, { name: event.target.value })
                  }
                  className="field min-w-0"
                />
                <input
                  aria-label={`Item ${index + 1} quantity`}
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={item.quantity}
                  onChange={(event) =>
                    updateItem(index, { quantity: Number(event.target.value) })
                  }
                  className="field"
                />
                <input
                  aria-label={`Item ${index + 1} unit price`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.unit_price}
                  onChange={(event) =>
                    updateItem(index, { unit_price: Number(event.target.value) })
                  }
                  className="field"
                />
                <input
                  aria-label={`Item ${index + 1} total`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={item.total_price}
                  onChange={(event) =>
                    updateItem(index, {
                      total_price: Number(event.target.value),
                    })
                  }
                  className="field"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() => removeItem(index)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <Field label="Notes">
        <textarea
          rows={3}
          value={receipt.notes}
          onChange={(event) => setField('notes', event.target.value)}
          className="field resize-y"
        />
      </Field>

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button type="button" variant="ghost" onClick={onCancel}>
          {syntheticDemo ? 'Close preview' : 'Choose another image'}
        </Button>
        {syntheticDemo ? (
          <p className="self-center text-sm text-slate-600">Preview only · nothing saved</p>
        ) : (
          <Button type="button" onClick={onSave} disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save receipt'}
          </Button>
        )}
      </div>
    </section>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block text-sm font-medium text-slate-700">
      <span className="mb-1.5 block">{label}</span>
      {children}
    </label>
  );
}

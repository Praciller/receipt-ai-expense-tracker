import { expect, test, type Page } from '@playwright/test';

const itemNames = (page: Page) => page.getByRole('textbox', { name: /^Item \d+ name$/ });

async function expectItemNames(page: Page, names: string[]) {
  await expect(itemNames(page)).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(itemNames(page).nth(index)).toHaveValue(name);
  }
}

test.describe('line item editing', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: /explore synthetic example/i }).click();
    await expectItemNames(page, ['Iced coffee', 'Bread']);
  });

  for (const [language, typed] of [
    ['English', 'Oat milk latte'],
    ['Thai', 'กาแฟเย็นใส่นม'],
  ] as const) {
    test(`keeps focus while typing a multi-character ${language} name`, async ({ page }) => {
      const input = page.getByLabel('Item 1 name');
      await input.clear();
      await input.focus();
      // Type into whatever has focus, one character at a time, as a person does.
      for (const character of typed) {
        await page.keyboard.type(character);
      }

      await expect(input).toBeFocused();
      await expectItemNames(page, [typed, 'Bread']);
    });
  }

  test('keeps names on the right rows while adding and removing rows', async ({ page }) => {
    const addItem = page.getByRole('button', { name: 'Add item' });
    await addItem.click();
    await page.getByLabel('Item 3 name').click();
    await page.keyboard.type('ข้าวผัด');
    await addItem.click();
    await page.getByLabel('Item 4 name').click();
    await page.keyboard.type('Green tea');
    await expectItemNames(page, ['Iced coffee', 'Bread', 'ข้าวผัด', 'Green tea']);

    // Removing an earlier row must keep the later rows' own DOM nodes.
    const thaiInput = await page.getByLabel('Item 3 name').elementHandle();
    await page.getByRole('button', { name: 'Remove item 2' }).click();
    await expectItemNames(page, ['Iced coffee', 'ข้าวผัด', 'Green tea']);
    expect(await thaiInput?.evaluate((node) => node.getAttribute('aria-label'))).toBe('Item 2 name');
    expect(await thaiInput?.evaluate((node) => node.isConnected)).toBe(true);

    await page.getByLabel('Item 2 name').click();
    await page.keyboard.press('End');
    await page.keyboard.type('กุ้ง');
    await addItem.click();
    await expectItemNames(page, ['Iced coffee', 'ข้าวผัดกุ้ง', 'Green tea', '']);

    for (let remaining = 4; remaining > 0; remaining -= 1) {
      await page.getByRole('button', { name: 'Remove item 1' }).click();
      await expect(itemNames(page)).toHaveCount(remaining - 1);
    }
    await expect(page.getByText('No line items were readable.')).toBeVisible();
  });
});

test('saves the warnings and status shown after the last edit', async ({ page }) => {
  // A synthetic provider result, answered in the browser: no inference runs.
  await page.route('**/api/receipts/parse', (route) =>
    route.fulfill({
      json: {
        receipt: {
          shop_name: 'Synthetic Cafe',
          date: '2025-06-13',
          raw_date_text: '2025-06-13',
          date_normalization: { calendar: 'gregorian', original_year: 2025, converted: false },
          items: [{ name: 'Coffee', quantity: 2, unit_price: 10, total_price: 18 }],
          subtotal: null,
          tax_amount: null,
          discount: null,
          service_charge: null,
          total_amount: 18,
          tax_id: null,
          category: 'food',
          currency: 'THB',
          confidence: 0.92,
          notes: '',
          warnings: ['1 line item does not match quantity × unit price.'],
          model_warnings: [],
          evidence: [],
          reconciliation_status: 'review_required',
          item_reconciliation: [
            { item_index: 0, expected_total: 20, extracted_total: 18, delta: -2, matched: false },
          ],
          item_mismatch_count: 1,
          item_total_delta: -2,
          receipt_total_delta: 0,
          reconciliation_warnings: ['1 line item does not match quantity × unit price.'],
          parse_status: 'review_required',
        },
        provider_used: 'external',
        model_used: 'synthetic-model',
        cached: false,
      },
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Select image' })).toBeEnabled();
  await page.getByLabel('Receipt image').setInputFiles({
    name: 'synthetic.png',
    mimeType: 'image/png',
    buffer: Buffer.from('synthetic'),
  });

  const warning = page.getByText('1 line item does not match quantity × unit price.');
  await expect(warning).toBeVisible();
  await page.getByLabel('Item 1 unit price').fill('9');
  await expect(warning).toBeHidden();
  await expect(page.getByText('parsed', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Save receipt' }).click();
  await expect(page.getByText('Saved locally to expense history.')).toBeVisible();

  const saved = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open('receipt-ledger');
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const all = open.result.transaction('receipts').objectStore('receipts').getAll();
          all.onerror = () => reject(all.error);
          all.onsuccess = () => resolve(all.result);
        };
      }),
  );
  expect(saved).toEqual([
    expect.objectContaining({
      warnings: [],
      model_warnings: [],
      reconciliation_warnings: [],
      reconciliation_status: 'reconciled',
      parse_status: 'parsed',
    }),
  ]);
});

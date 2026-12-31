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

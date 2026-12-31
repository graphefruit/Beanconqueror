import { expect, type Locator, type Page } from '@playwright/test';

/** What every form with changes asks before it closes. */
export function discardQuestion(page: Page): Locator {
  return page.getByRole('alertdialog', {
    name: 'Close without saving?',
    exact: true,
  });
}

/** Answers it; its keys are slotted into the dialog, so they are found on the page. */
export async function answerDiscardQuestion(
  page: Page,
  answer: 'Keep editing' | 'Discard',
): Promise<void> {
  await expect(discardQuestion(page)).toBeVisible();
  await page.getByRole('button', { name: answer, exact: true }).click();
  await expect(discardQuestion(page)).toHaveCount(0);
}

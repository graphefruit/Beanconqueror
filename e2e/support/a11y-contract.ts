import { expect, type Page } from '@playwright/test';

import {
  contractViolations,
  type ScreenContract,
  type ScreenFacts,
} from './a11y-contract-rules.ts';
import { scan, settle } from './axe';

/**
 * Checks the view on top against the accessibility contract of a screen (see
 * `a11y-contract-rules.ts`) and runs axe on it, which must find nothing. Role locators see only
 * the top overlay; the chips and expandables are read from the elements not hidden from screen
 * readers.
 */
export async function expectScreenContract(
  page: Page,
  contract: ScreenContract,
): Promise<void> {
  // Until the page left behind is hidden, its heading counts too.
  await settle(page);
  const items = await Promise.all(
    (contract.items ?? []).map(async (name) => {
      const item = page
        .getByRole('list')
        .getByRole('listitem')
        .filter({ has: page.getByRole('heading', { name, exact: true }) });
      return {
        name,
        listItems: await item.count(),
        menus: await item
          .getByRole('button', {
            name: `More actions for ${name}`,
            exact: true,
          })
          .count(),
      };
    }),
  );
  const facts: ScreenFacts = {
    h1: await page
      .getByRole('heading', { level: 1 })
      .evaluateAll((headings) =>
        headings
          .filter((heading) => !heading.closest('[inert]'))
          .map((heading) => (heading as HTMLElement).innerText.trim()),
      ),
    items,
    ...(await page.evaluate(() => {
      const shown = (element: Element) =>
        !element.closest('[aria-hidden="true"], [inert], .ion-page-hidden') &&
        element.getClientRects().length > 0;
      const nameOf = (element: Element) =>
        (
          element.getAttribute('aria-label') ??
          element.textContent ??
          ''
        ).trim();
      const BUTTONS = ['BUTTON', 'ION-BUTTON', 'ION-FAB-BUTTON'];
      return {
        chips: [...document.querySelectorAll('ion-chip')]
          .filter(shown)
          .map((chip) => ({
            name: nameOf(chip),
            role: chip.getAttribute('role'),
            focusable: (chip as HTMLElement).tabIndex >= 0,
          })),
        expandables: [...document.querySelectorAll('[aria-expanded]')]
          .filter(shown)
          .map((element) => ({
            name: nameOf(element),
            role:
              element.getAttribute('role') ??
              (BUTTONS.includes(element.tagName)
                ? 'button'
                : element.tagName.toLowerCase()),
          })),
      };
    })),
  };
  expect.soft(contractViolations(facts, contract)).toEqual([]);
  expect.soft(await scan(page), 'axe violations').toEqual([]);
}

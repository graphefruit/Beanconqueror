import { expect, type Locator, type Page } from '@playwright/test';

/**
 * Helpers for the brew and bean details: a bar with Back, Edit and "…", the
 * head as the card of the entry, the values in groups (regions named by
 * their heading, each a term–value list) and the main button in the footer.
 */

/** The details shown last, of a brew or a bean. */
export function details(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return page.locator('brew-detail, app-beans-detail').last();
}

/** The head of the details: picture, name, lines and marks. */
export function detailHead(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return details(page).locator('app-detail-head');
}

/** The title of the bar of the details: the kind of the entry. */
export function detailTitle(
  page: Page,
  scope: Locator = details(page),
): Locator {
  return scope.getByRole('heading', { level: 1 });
}

/** The name of the entry in the head of the details. */
export function detailName(page: Page): Locator {
  return details(page).getByRole('heading', { level: 2 });
}

/** A group of the details by its heading. */
export function detailGroup(page: Page, name: string): Locator {
  return details(page).getByRole('region', { name, exact: true });
}

/** The headings of the groups, in their order, once the groups are shown. */
export async function detailGroupNames(page: Page): Promise<string[]> {
  const headings = details(page).getByRole('heading', { level: 3 });
  await expect(headings.first()).toBeVisible();
  return headings.allTextContents();
}

/**
 * A term of exactly `text`; a pair also says both its names after it
 * ("Dose → amount" then "Dose and Amount of water").
 */
function term(text: string): RegExp {
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^\\s*${escaped}(?:\\s*$|(?=[A-Z]))`);
}

/**
 * The value under the term `label` (its definition: what is shown and, for
 * a screen reader, said); `scope` narrows it to a group.
 */
export function detailDefinition(
  page: Page,
  label: string,
  scope: Locator = details(page),
): Locator {
  // A cell holds a term and its value; the list has no role for the pair.
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const cells = scope.locator('.bq-card-value');
  return cells
    .filter({ has: page.getByRole('term').filter({ hasText: term(label) }) })
    .getByRole('definition');
}

/** The value under the term `label` as it is shown. */
export function detailValue(
  page: Page,
  label: string,
  scope: Locator = details(page),
): Locator {
  // The first span holds what is shown; a second one what is said instead.
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return detailDefinition(page, label, scope).locator('span').first();
}

/** The terms of a group, in their order; a pair says both its names. */
export async function detailTerms(group: Locator): Promise<string[]> {
  await expect(group).toBeVisible();
  return group
    .getByRole('term')
    .evaluateAll((terms) =>
      terms
        .filter((term) => (term as HTMLElement).offsetParent !== null)
        .map((term) =>
          (
            term.querySelector('[aria-hidden="true"]') ?? term
          ).textContent!.trim(),
        ),
    );
}

/**
 * A button of the bar of the details: Back, Edit or "…"; `scope` is the
 * page of another kind with the same bar (a grinder, a method).
 */
export function detailBarButton(
  page: Page,
  name: 'Back' | 'Edit' | 'More',
  scope: Locator = details(page),
): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  const bar = scope.locator('app-detail-bar');
  if (name === 'More') {
    return bar.getByRole('button', { name: /^More actions for / });
  }
  // Edit is named with its object: "Edit brew".
  return name === 'Edit'
    ? bar.getByRole('button', {
        name: /^Edit (brew|bean|grinder|preparation|water|vessel)$/,
      })
    : bar.getByRole('button', { name, exact: true });
}

/**
 * The word "Edit" in the bar of `scope`, shown where the bar has room; the
 * pencil stands in for it where it has not.
 */
export function detailBarEditWord(scope: Locator): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return scope.locator('app-detail-bar .edit').getByText('Edit', {
    exact: true,
  });
}

/** The main button in the footer of the details. */
export function detailMainButton(page: Page): Locator {
  // eslint-disable-next-line playwright/no-raw-locators -- tag locators live in the support files (R14)
  return details(page).locator('ion-footer').getByRole('button');
}

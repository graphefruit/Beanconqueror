import { expect, type Locator, type Page } from '@playwright/test';

import { waitForScrollRest } from './virtual-list';

/**
 * The cards of an equipment list: the rows of its list, each
 * one button named with the values of its entry (R14), opening to more values,
 * a row "All details" and a bar "Edit · …".
 */
export function listCards(page: Page): Locator {
  return page.getByRole('listitem').filter({
    visible: true,
    has: page
      .getByRole('button', { expanded: false })
      .or(page.getByRole('button', { expanded: true })),
  });
}

function startsWith(text: string): RegExp {
  // A card without a line below its name is named by its name alone.
  return new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( ?, |$)`);
}

export function listCard(page: Page, name: string): Locator {
  return listCards(page).filter({
    has: page.getByRole('button', { name: startsWith(name) }),
  });
}

/** The button of a card, which opens and closes it. */
export function listCardButton(page: Page, name: string): Locator {
  return listCard(page, name).getByRole('button', { name: startsWith(name) });
}

/** The names of the cards on screen, from top to bottom. */
export async function listNames(page: Page): Promise<string[]> {
  // The title shows the name word by word, then the words only said.
  return listCards(page).evaluateAll((cards) =>
    cards.map((card) =>
      [...card.querySelectorAll('.title .first, .title .word')]
        .map((word) => word.textContent)
        .join(' '),
    ),
  );
}

/** The line below the name of a card, its parts as shown. */
export async function cardSubline(card: Locator): Promise<string[]> {
  return card.evaluate((element) =>
    [...element.querySelectorAll('.sub .part')].map((part) =>
      // A part with a short form, as it reads in full.
      ((part.querySelector('.long') ?? part).textContent ?? '')
        .replace(/\s+/g, ' ')
        .trim(),
    ),
  );
}

/** The values at the fixed places of a card, closed or open, as `cardFacts`. */
export function cardPlaces(card: Locator): Promise<string[]> {
  return valuesIn(card, '.values .bq-card-value');
}

/**
 * The values only an opened card has, as shown: label and value per line; a
 * value said in other words counts as shown.
 */
export function cardFacts(card: Locator): Promise<string[]> {
  return valuesIn(card, '.bq-facts > div, .extra .bq-card-value');
}

async function valuesIn(card: Locator, rows: string): Promise<string[]> {
  return card.evaluate(
    (element, selector) =>
      [...element.querySelectorAll(selector)].map((row) => {
        const value =
          row.querySelector('dd [aria-hidden="true"]') ??
          row.querySelector('dd');
        return `${row.querySelector('dt')?.textContent?.trim()}: ${(
          value?.textContent ?? ''
        )
          .replace(/\s+/g, ' ')
          .trim()}`;
      }),
    rows,
  );
}

/** Opens a card, unless it is open. */
export async function openListCard(page: Page, name: string): Promise<void> {
  const button = listCardButton(page, name);
  if ((await button.getAttribute('aria-expanded')) !== 'true') {
    await button.click();
  }
  await expect(button).toHaveAttribute('aria-expanded', 'true');
  await waitForScrollRest(button);
}

/** Opens the menu "…" of a card. */
export async function openCardMenu(page: Page, name: string): Promise<void> {
  await openListCard(page, name);
  await listCard(page, name)
    .getByRole('button', { name: `More actions for ${name}` })
    .click();
}

/** Opens the menu of a card and picks an entry. */
export async function cardAction(
  page: Page,
  name: string,
  action: string | RegExp,
): Promise<void> {
  await openCardMenu(page, name);
  await page
    .getByRole('menuitem', { name: action, exact: typeof action === 'string' })
    .click();
}

/** Picks a key of an opened card: "All details" ("Details" in the lists of before), "Edit" or "Restore". */
export async function cardBarAction(
  page: Page,
  name: string,
  action: 'All details' | 'Details' | 'Edit' | 'Connect' | 'Restore',
): Promise<void> {
  await openListCard(page, name);
  await listCard(page, name)
    .getByRole('button', { name: action, exact: true })
    .click();
}

/**
 * The entries of the open sheet "More actions" as a screen reader names
 * them: "Brews, 5".
 */
export async function sheetEntryNames(page: Page): Promise<string[]> {
  const entries = page.getByRole('menuitem');
  await expect(entries.first()).toBeVisible();
  return entries.evaluateAll((items) =>
    items.map(
      (item) =>
        item.getAttribute('aria-label') ?? (item.textContent ?? '').trim(),
    ),
  );
}

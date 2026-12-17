import type { Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { createBeanDataSet, type BeanDataSet } from './support/bean-data';
import { BEAN_TEST_NOW, dialogsClosed } from './support/beans';
import { openFromProfile } from './support/profile';
import {
  deleteSheet,
  greenBeanAction,
  greenBeanCard,
  greenBeanCards,
} from './support/roasting';
import { seedDatabase } from './support/seed';
import { readStoredValue } from './support/stored-values';
import { toast, toastButton } from './support/toast';

/**
 * Deleting a green bean: the sheet names what goes along and offers archiving
 * instead; once Undo is gone it is removed together with the entries that
 * depend on it, and each removed entry leaves a local note. A grinder and a
 * preparation method are deleted with Undo as well (mill-actions.spec.ts,
 * preparation-actions.spec.ts).
 */

interface Stored {
  config: { uuid: string; rev?: number };
}

const DOOMED = 'Doomed entry';
const DOOMED_UUID = 'doomed-uuid';

async function startWith(page: Page, data: object): Promise<void> {
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
}

const uuids = (entries: readonly Stored[]) =>
  entries.map((entry) => entry.config.uuid);

async function storedUuids(page: Page, key: string): Promise<string[]> {
  return uuids((await readStoredValue<Stored[]>(page, key)) ?? []);
}

/**
 * Deletes the entry named `DOOMED` on the open list, first closing the sheet,
 * then taking Undo, and checks what is stored afterwards and after a restart.
 */
async function deleteAndCheck(
  page: Page,
  flow: {
    /** The text of the sheet: what goes along. */
    text: string;
    toast: string;
    /** What is stored afterwards, per collection. */
    left: Record<string, string[]>;
    /** The removed entries in the order of their notes. */
    removed: [collection: string, entry: Stored][];
    /** Brings the list back after a restart. */
    open: () => Promise<void>;
  },
): Promise<void> {
  const card = greenBeanCard(page, DOOMED);
  const sheet = deleteSheet(page);
  const choose = async () => {
    await greenBeanAction(page, DOOMED, 'Delete');
    await expect(
      page.getByRole('dialog', { name: `Delete “${DOOMED}”?` }),
    ).toBeVisible();
    await expect(sheet).toContainText(flow.text);
  };
  const stored = async () =>
    Object.fromEntries(
      await Promise.all(
        Object.keys(flow.left).map(
          async (key) => [key, await storedUuids(page, key)] as const,
        ),
      ),
    );
  const before = await stored();

  await choose();
  await sheet.getByRole('button', { name: 'Close' }).click();
  await dialogsClosed(page);
  await expect(card).toBeVisible();
  expect(await stored()).toEqual(before);

  await choose();
  await sheet.getByRole('button', { name: 'Delete anyway' }).click();
  await expect(toast(page, flow.toast)).toBeVisible();
  await expect(card).toHaveCount(0);
  await toastButton(page, flow.toast, 'Undo').click();
  await expect(card).toBeVisible();
  expect(await stored()).toEqual(before);

  await choose();
  await sheet.getByRole('button', { name: 'Delete anyway' }).click();
  // Nothing is deleted while Undo is offered.
  expect(await stored()).toEqual(before);
  await toastButton(page, flow.toast, 'Close').click();
  await dialogsClosed(page);
  await expect(card).toHaveCount(0);
  await expect.poll(stored).toEqual(flow.left);

  const device = await readStoredValue<{ device_id: string }>(page, 'DEVICE');
  const notes = flow.removed.map(([collection, entry]) => ({
    collection,
    uuid: entry.config.uuid,
    deleted_at: expect.any(Number),
    device_id: device?.device_id,
    rev: entry.config.rev ?? 0,
  }));
  await expect
    .poll(() => readStoredValue(page, 'DELETION_JOURNAL'))
    .toEqual(notes);

  // The same after a restart.
  await page.goto('/');
  await flow.open();
  await expect(greenBeanCards(page).first()).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await stored()).toEqual(flow.left);
  expect(await readStoredValue(page, 'DELETION_JOURNAL')).toEqual(notes);
}

test('deleting a green bean removes it, the beans roasted from it and their brews once Undo is gone', async ({
  page,
}) => {
  const base: BeanDataSet = createBeanDataSet({ now: BEAN_TEST_NOW });
  const green = (name: string, uuid: string) => ({
    name,
    note: '',
    date: '',
    config: { ...base.BEANS[0].config, uuid },
    aromatics: '',
    weight: 1000,
    finished: false,
    cost: 0,
    attachments: [],
    cupping_points: '',
    decaffeinated: false,
    url: '',
    ean_article_number: '',
    rating: 0,
    bean_information: [],
  });
  // The two beans with the most brews were roasted from the green bean.
  const brewsOf = (uuid: string) =>
    base.BREWS.filter((brew) => brew.bean === uuid).length;
  const roasted = new Set(
    uuids(
      [...base.BEANS]
        .sort((a, b) => brewsOf(b.config.uuid) - brewsOf(a.config.uuid))
        .slice(0, 2),
    ),
  );
  const beans = base.BEANS.map((bean) =>
    roasted.has(bean.config.uuid)
      ? {
          ...bean,
          bean_roast_information: {
            ...bean.bean_roast_information,
            bean_uuid: DOOMED_UUID,
          },
        }
      : bean,
  );
  const own = base.BREWS.filter((brew) => roasted.has(brew.bean));
  expect(own.length).toBeGreaterThan(2);
  await startWith(page, {
    ...base,
    BEANS: beans,
    GREEN_BEANS: [
      green('Kept green bean', 'kept-uuid'),
      green(DOOMED, DOOMED_UUID),
    ],
    SETTINGS: [{ ...base.SETTINGS[0], show_roasting_section: true }],
  });
  const open = () => openFromProfile(page, 'Green beans');
  await open();

  await deleteAndCheck(page, {
    text: `2 roasted beans and ${own.length} brews are deleted with it.`,
    toast: `“${DOOMED}” deleted · with 2 roasted beans and ${own.length} brews`,
    left: {
      GREEN_BEANS: ['kept-uuid'],
      BEANS: uuids(beans.filter((bean) => !roasted.has(bean.config.uuid))),
      BREWS: uuids(base.BREWS.filter((brew) => !roasted.has(brew.bean))),
    },
    removed: [
      ...own.map((brew) => ['BREWS', brew] as [string, Stored]),
      ...beans
        .filter((bean) => roasted.has(bean.config.uuid))
        .map((bean) => ['BEANS', bean] as [string, Stored]),
      ['GREEN_BEANS', green(DOOMED, DOOMED_UUID)],
    ],
    open,
  });
});

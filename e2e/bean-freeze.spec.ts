import { expect, test } from './fixtures';
import {
  BEANS,
  createBeanDataSet,
  PORTION_GROUP_ID,
} from './support/bean-data';
import { freezeSheet, thawSheet } from './support/bean-freeze';
import {
  BEAN_TEST_NOW,
  beanAction,
  beanCard,
  beanCardHead,
  beanCards,
  beanStateCount,
  dialogsClosed,
  findBean,
  NO_BEAN_FILTER,
  openBeansTab,
  searchBeans,
  seededBean,
  showBeanSegment,
  startWithBeans,
  storedBean,
  storedBeanFilters,
  storedBeans,
  storedBeansNamed,
} from './support/beans';
import { expectBrewFormOpen, saveBrew } from './support/brew-form';
import { storedBrews } from './support/brew-list';
import { seedDatabase } from './support/seed';
import { toast, toastButton } from './support/toast';

/**
 * Characterization of freezing and thawing beans as it works today. On a
 * device a tap on the freeze date opens the date picker; the web build has
 * none and sets the current time instead.
 */

/** Milliseconds between a stored date and the time the clock was set to. */
function sinceTestStart(date: string): number {
  return new Date(date).getTime() - BEAN_TEST_NOW.getTime();
}

test('freezing a bag in portions creates frozen beans and reduces the bag', async ({
  page,
}) => {
  const data = await startWithBeans(page);
  const before = seededBean(data, BEANS.alpha);

  await beanAction(page, BEANS.alpha, 'Freeze');
  const sheet = freezeSheet(page, BEANS.alpha);
  // 250 g less the 36.5 g that were brewed can be frozen.
  await expect(sheet.getByText(/^213\.5\sg left in the bag$/)).toBeVisible();
  await expect(
    sheet.getByRole('radio', { name: 'In portions' }),
  ).toHaveAttribute('aria-checked', 'true');
  // Four portions of 25 g to start with; the freeze date is today.
  await expect(
    sheet.getByRole('group', { name: '4 portions, 25 g each' }),
  ).toBeVisible();
  await expect(
    sheet.getByText(/^Total 100\sg · left 113\.5\sg$/),
  ).toBeVisible();
  await expect(
    sheet.getByRole('button', { name: /^Frozen date Today, / }),
  ).toBeVisible();
  await sheet.getByRole('button', { name: 'Freeze 4 portions' }).click();

  await expect(toast(page, '4 portions frozen: ')).toBeVisible();
  await dialogsClosed(page);
  const [bag, ...portions] = await storedBeansNamed(page, BEANS.alpha);
  // The weight of the bag goes down by what was frozen, the cost with it.
  expect(bag).toEqual({
    ...before,
    weight: 150,
    cost: 7.5,
    frozenGroupId: expect.stringMatching(/.+/),
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  expect(portions).toHaveLength(4);
  for (const frozen of portions) {
    expect(frozen).toEqual({
      ...before,
      weight: 25,
      cost: 1.25,
      frozenId: expect.stringMatching(/^[0-9a-j]{6}$/),
      frozenGroupId: bag.frozenGroupId,
      frozenDate: expect.any(String),
      config: expect.objectContaining({ rev: 1 }),
    });
    expect(frozen.config.uuid).not.toBe(before.config.uuid);
    expect(sinceTestStart(frozen.frozenDate)).toBeGreaterThanOrEqual(0);
    expect(sinceTestStart(frozen.frozenDate)).toBeLessThan(60_000);
  }
  // The message names every id.
  for (const frozen of portions) {
    await expect(toast(page, frozen.frozenId)).toBeVisible();
  }
  // The list shows the beans in stock: it offers to show the new bag, which
  // then takes the focus.
  await toastButton(page, '4 portions frozen: ', 'Show').click();
  await expect(
    page.getByRole('button', {
      name: new RegExp(`^${BEANS.alpha} ?, Frozen, since .+ in 4 portions`),
    }),
  ).toBeFocused();

  // Four frozen beans more, stored as such after a reload too.
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(7);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(8);
  await page.reload();
  await openBeansTab(page);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(8);
});

test('undo takes the portions back and gives the bag its weight again', async ({
  page,
}) => {
  const data = await startWithBeans(page);
  const before = seededBean(data, BEANS.alpha);

  await beanAction(page, BEANS.alpha, 'Freeze');
  await freezeSheet(page, BEANS.alpha)
    .getByRole('button', { name: 'Freeze 4 portions' })
    .click();
  await toastButton(page, '4 portions frozen', 'Undo').click();

  await expect
    .poll(async () => storedBeansNamed(page, BEANS.alpha))
    .toEqual([
      {
        ...before,
        config: {
          ...before.config,
          rev: 2,
          updated_at: expect.any(Number),
          updated_by: expect.any(String),
        },
      },
    ]);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(4);
});

test('portions of half grams in several sizes each keep their weight and storage', async ({
  page,
}) => {
  await startWithBeans(page);
  await beanAction(page, BEANS.alpha, 'Freeze');
  const sheet = freezeSheet(page, BEANS.alpha);
  const storage = sheet.getByRole('button', { name: /^Freezing storage type/ });
  await expect(storage).toHaveCount(1);

  await sheet.getByRole('textbox', { name: 'Portions' }).fill('2');
  const grams = sheet.getByRole('textbox', { name: 'Grams per portion' });
  await grams.fill('18.5');
  await grams.blur();
  await sheet.getByRole('button', { name: 'Other size' }).click();
  const other = sheet.getByRole('group', { name: '1 portion, 18.5 g each' });
  await other.getByRole('textbox', { name: 'Grams per portion' }).fill('40');
  await expect(storage).toHaveCount(2);
  await sheet
    .getByRole('group', { name: '1 portion, 40 g each' })
    .getByRole('button', { name: /^Freezing storage type/ })
    .click();
  await expect(
    page.getByRole('dialog', {
      name: 'Freezing storage type, size 2 of 2: 1 portion, 40 g each',
    }),
  ).toBeVisible();
  await page.getByRole('radio', { name: 'Zip lock' }).click();
  await expect(storage.nth(1)).toBeFocused();
  await expect(sheet.getByText(/^Total 77\sg · left 136\.5\sg$/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Freeze 3 portions' }).click();

  await expect(toast(page, '3 portions frozen: ')).toBeVisible();
  const [bag, ...portions] = await storedBeansNamed(page, BEANS.alpha);
  expect(bag.weight).toBe(173);
  expect(
    portions.map((portion) => [portion.weight, portion.frozenStorageType]),
  ).toEqual([
    [18.5, 'UNKNOWN'],
    [18.5, 'UNKNOWN'],
    [40, 'ZIP_LOCK'],
  ]);
});

test('more portions than the bag holds are said in the foot and freeze nothing', async ({
  page,
}) => {
  const data = await startWithBeans(page);
  await beanAction(page, BEANS.alpha, 'Freeze');
  const sheet = freezeSheet(page, BEANS.alpha);

  const count = sheet.getByRole('textbox', { name: 'Portions' });
  await count.fill('9');
  await count.blur();

  await expect(
    sheet.getByText(/^11\.5\sg more than in the bag$/),
  ).toBeVisible();
  const freeze = sheet.getByRole('button', { name: 'Freeze 9 portions' });
  await expect(freeze).toHaveAttribute('aria-disabled', 'true');
  // Held, it stays reachable: a tap says why and freezes nothing.
  await freeze.dispatchEvent('click');
  await expect(sheet).toBeVisible();
  expect(await storedBeans(page)).toHaveLength(data.BEANS.length);
});

test('freezing a whole bag keeps the bean and marks it as frozen', async ({
  page,
}) => {
  const data = await startWithBeans(page);
  const before = seededBean(data, BEANS.small);
  await findBean(page, BEANS.small);

  await beanAction(page, BEANS.small, 'Freeze');
  const sheet = freezeSheet(page, BEANS.small);
  await expect(sheet.getByText(/^20\sg left in the bag$/)).toBeVisible();
  await sheet.getByRole('radio', { name: 'Whole bag' }).click();
  await sheet.getByRole('button', { name: 'Freeze whole bag' }).click();

  await expect(toast(page, `“${BEANS.small}” frozen: `)).toBeVisible();
  await dialogsClosed(page);
  const frozen = await storedBean(page, BEANS.small);
  expect(frozen).toEqual({
    ...before,
    frozenId: expect.stringMatching(/.+/),
    frozenDate: expect.any(String),
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  expect(sinceTestStart(frozen.frozenDate)).toBeGreaterThanOrEqual(0);
  expect(sinceTestStart(frozen.frozenDate)).toBeLessThan(60_000);
  expect(await storedBeans(page)).toHaveLength(14);

  // The search for the bean is still active: none of the six beans left.
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(6);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(5);
});

test('thawing a whole frozen bean makes it available again and keeps the filters', async ({
  page,
}) => {
  const filters = {
    OPEN: NO_BEAN_FILTER,
    FROZEN: NO_BEAN_FILTER,
    ARCHIVED: { ...NO_BEAN_FILTER, favourite: true },
  };
  const data = await startWithBeans(page, {
    settings: { bean_filter: filters },
  });
  const before = seededBean(data, BEANS.frozen);
  await showBeanSegment(page, 'Frozen');
  // The filter sheet writes the filter of the list in full; the others stay.
  const shown = await storedBeanFilters(page);
  expect(shown).toMatchObject(filters);

  await beanAction(page, BEANS.frozen, 'Thaw');
  const sheet = thawSheet(page, BEANS.frozen);
  await expect(
    sheet.getByRole('radio', { name: /^All · 250\sg$/ }),
  ).toHaveAttribute('aria-checked', 'true');
  // 10 days until it was frozen, 200 days in the freezer count as 2.
  await expect(
    sheet.getByText(/^200 frozen days count as 2 days$/),
  ).toBeVisible();
  await expect(sheet.getByText(/^12 Days$/)).toBeVisible();
  await sheet.getByRole('button', { name: 'Thaw', exact: true }).click();

  await expect(toast(page, `“${BEANS.frozen}” thawed`)).toBeVisible();
  await dialogsClosed(page);
  const thawed = await storedBean(page, BEANS.frozen);
  expect(thawed).toEqual({
    ...before,
    unfrozenDate: expect.any(String),
    config: {
      ...before.config,
      rev: 1,
      updated_at: expect.any(Number),
      updated_by: expect.any(String),
    },
  });
  expect(sinceTestStart(thawed.unfrozenDate)).toBeGreaterThanOrEqual(0);
  expect(sinceTestStart(thawed.unfrozenDate)).toBeLessThan(60_000);

  await expect.poll(() => beanStateCount(page, 'Available')).toBe(8);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(3);
  expect(await storedBeanFilters(page)).toEqual(shown);
});

test('thawing a part of a frozen portion splits it, and undo takes it back', async ({
  page,
}) => {
  const data = await startWithBeans(page);
  const before = seededBean(data, BEANS.portion);
  await showBeanSegment(page, 'Frozen');

  // The first row of the bag opens the sheet of its portion.
  await beanAction(page, BEANS.portion, 'Thaw');
  const sheet = thawSheet(page, BEANS.portion);
  await expect(sheet.getByText(/^Portion 1 · ZP1$/)).toBeVisible();
  await expect(sheet.getByText(/^2 portions · 160\sg$/)).toBeVisible();
  await sheet.getByRole('radio', { name: 'Part' }).click();
  const grams = sheet.getByRole('textbox', { name: 'Grams' });
  await grams.fill('30');
  await grams.blur();
  await expect(sheet.getByText(/^50\sg$/)).toBeVisible();
  await sheet.getByRole('button', { name: /^Thaw 30\sg$/ }).click();

  const message = `30 g of “${BEANS.portion}” thawed`;
  await expect(toast(page, message)).toBeVisible();
  const portions = await storedBeansNamed(page, BEANS.portion);
  expect(portions).toHaveLength(4);
  // The frozen rest keeps its id; weight and cost are split by weight.
  expect(portions[0]).toMatchObject({
    weight: 50,
    cost: 2.5,
    frozenId: before.frozenId,
    frozenDate: before.frozenDate,
    unfrozenDate: '',
    frozenGroupId: PORTION_GROUP_ID,
  });
  const thawed = portions[3];
  expect(thawed).toMatchObject({
    weight: 30,
    cost: 1.5,
    frozenDate: before.frozenDate,
    frozenGroupId: PORTION_GROUP_ID,
  });
  expect(thawed.frozenId).not.toBe(before.frozenId);
  expect(thawed.config.uuid).not.toBe(before.config.uuid);
  expect(sinceTestStart(thawed.unfrozenDate)).toBeGreaterThanOrEqual(0);
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(8);

  await toastButton(page, message, 'Undo').click();

  await expect
    .poll(async () => (await storedBeansNamed(page, BEANS.portion)).length)
    .toBe(3);
  expect((await storedBeansNamed(page, BEANS.portion))[0]).toMatchObject({
    weight: 80,
    cost: 4,
    frozenId: before.frozenId,
  });
  await expect.poll(() => beanStateCount(page, 'Available')).toBe(7);
});

test('an old bean frozen without a weight thaws at once, with undo', async ({
  page,
}) => {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  const old = data.BEANS.find((bean) => bean.name === BEANS.frozen)!;
  old.weight = 0;
  old.frozenId = '';
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await showBeanSegment(page, 'Frozen');

  await beanAction(page, BEANS.frozen, 'Thaw');

  const message = `“${BEANS.frozen}” thawed`;
  await expect(toast(page, message)).toBeVisible();
  await expect(thawSheet(page, BEANS.frozen)).toHaveCount(0);
  await expect
    .poll(async () => (await storedBean(page, BEANS.frozen)).unfrozenDate)
    .toBeTruthy();

  await toastButton(page, message, 'Undo').click();

  await expect
    .poll(async () => (await storedBean(page, BEANS.frozen)).unfrozenDate)
    .toBe('');
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(4);
});

test('a frozen portion is thawed from its row and brewed from its sheet, frozen as it is', async ({
  page,
}) => {
  await startWithBeans(page);
  await showBeanSegment(page, 'Frozen');
  const head = beanCardHead(page, BEANS.portion);
  await head.click();
  await expect(head).toHaveAttribute('aria-expanded', 'true');
  const card = beanCard(page, BEANS.portion).first();

  // The row first, then its button, which names the portion it thaws.
  const row = card.getByRole('button', { name: /^Portion 2, / });
  await row.focus();
  await page.keyboard.press('Tab');
  const thaw = card.getByRole('button', { name: 'Thaw, Portion 2, ZP2' });
  await expect(thaw).toBeFocused();
  const target = (await thaw.boundingBox())!;
  expect(target.height).toBeGreaterThanOrEqual(44);
  await row.click();
  await page.getByRole('menuitem', { name: 'Brew', exact: true }).click();
  await expectBrewFormOpen(page);
  await saveBrew(page);

  const portion = (await storedBeansNamed(page, BEANS.portion)).find(
    (bean) => bean.frozenId === 'ZP2',
  )!;
  expect(portion.unfrozenDate).toBeFalsy();
  await expect
    .poll(async () =>
      (await storedBrews(page)).filter(
        (one) => one.bean === portion.config.uuid,
      ),
    )
    .toHaveLength(1);
  await expect.poll(() => beanStateCount(page, 'Frozen')).toBe(4);
});

test('thawed portions of one bag share a card in stock, beside the bag they came from', async ({
  page,
}) => {
  const data = createBeanDataSet({ now: BEAN_TEST_NOW });
  const portions = data.BEANS.filter((bean) => bean.name === BEANS.portion);
  // Two of the three portions thawed, one still frozen.
  for (const portion of portions.slice(0, 2)) {
    portion.unfrozenDate = portion.frozenDate;
  }
  await page.clock.install({ time: BEAN_TEST_NOW });
  await seedDatabase(page, data);
  await page.goto('/');
  await openBeansTab(page);
  await searchBeans(page, 'Zeta');

  // The bag they came from, the thawed pair and the frozen one.
  await expect(beanCards(page)).toHaveCount(3);
  const head = beanCardHead(page, BEANS.portion).first();
  await expect(head).toHaveAccessibleName(
    // The card stands for both portions: it names neither id.
    new RegExp(
      `^${BEANS.portion} ?, Thawed, (?!.*ZP).*160 grams in 2 portions`,
    ),
  );
  await head.click();
  const card = beanCard(page, BEANS.portion).first();
  // Compact names the state below the name only; the portions keep the
  // numbers of their whole bag.
  await expect(
    card.getByRole('button', { name: /^Brew, Portion \d, ZP\d$/ }),
  ).toHaveCount(2);
  await expect(
    card.getByRole('button', { name: /^Portion \d, 80 g, Frozen id ZP\d$/ }),
  ).toHaveText([
    /^\s*Portion 1\s*ZP\d\s*Thawed\s· 80\sg/,
    /^\s*Portion 2\s*ZP\d\s*Thawed\s· 80\sg/,
  ]);
});

import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { openFirstBeanCard } from './support/beans';
import {
  BREW_TEST_START,
  brewAction,
  brewBar,
  brewField,
  openAddBrew,
} from './support/brew-form';
import { startWithFirstBrew } from './support/first-brew';
import { startWithSkippedFirstRun } from './support/first-run';
import { tabKey } from './support/keyboard';
import { openTab } from './support/navigation';

/**
 * VoiceOver and TalkBack must only find the overlay on top. The app opens
 * sheets above the page and stacks dialogs: the aroma picker above the tasting
 * notes, a sheet above the brew form, a choice list above the bean form.
 * Otherwise touching the empty space of the top dialog, or having the screen
 * read from the top, reads what lies underneath. Everything below the top
 * overlay stays open but is inert and hidden from the accessibility tree until
 * the top one closes; then focus returns to the control that opened it. Tab
 * and Shift+Tab go round in the overlay on top as they would without the rest
 * being inert.
 */

/**
 * A control below the top overlay, in a dialog underneath or in the page.
 * Role locators leave out what screen readers cannot reach, so it is only
 * found with `includeHidden`.
 */
function behind(
  page: Page,
  role: 'button' | 'link' | 'textbox',
  name: string | RegExp,
): Locator {
  return page.getByRole(role, {
    name,
    exact: typeof name === 'string',
    disabled: false,
    includeHidden: true,
  });
}

/** The modal overlays of Ionic that the app opens. */
const OVERLAYS =
  'ion-modal, ion-popover, ion-alert, ion-action-sheet, ion-loading';

/** What `recordOpenOverlays` keeps in the page. */
interface OpenOverlays {
  __bqOpenOverlays: WeakSet<EventTarget>;
}

/**
 * Runs in the page before the app: an overlay counts as open from Ionic's
 * `ion…DidPresent` until its `ion…WillDismiss`.
 */
function recordOpenOverlays(): void {
  const open = new WeakSet<EventTarget>();
  (window as unknown as OpenOverlays).__bqOpenOverlays = open;
  for (const prefix of [
    'ionModal',
    'ionPopover',
    'ionAlert',
    'ionActionSheet',
    'ionLoading',
  ]) {
    document.addEventListener(
      `${prefix}DidPresent`,
      (event) => {
        if (event.target) open.add(event.target);
      },
      true,
    );
    document.addEventListener(
      `${prefix}WillDismiss`,
      (event) => {
        if (event.target) open.delete(event.target);
      },
      true,
    );
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(recordOpenOverlays);
});

interface OverlayState {
  /** An overlay Ionic has finished opening and not started to close. */
  open: boolean;
  /** Keyboard focus is inside it. */
  focused: boolean;
}

/**
 * The overlay that holds `control`. Controls often sit in
 * shadow roots, so the way up leaves them through their host.
 */
function overlayOf(control: Locator): Promise<OverlayState> {
  return control.evaluate((element, overlays) => {
    let node: Node | null = element;
    while (node && !(node instanceof Element && node.matches(overlays))) {
      node = node instanceof ShadowRoot ? node.host : node.parentNode;
    }
    const open = (window as unknown as OpenOverlays).__bqOpenOverlays;
    return {
      open: node !== null && open.has(node),
      focused: node?.contains(document.activeElement) ?? false,
    };
  }, OVERLAYS);
}

/** Whether keyboard focus is in the overlay that holds `control`. */
async function focusIsInOverlayOf(control: Locator): Promise<boolean> {
  return (await overlayOf(control)).focused;
}

/**
 * Waits until Ionic has finished opening the overlay that holds `control`
 * and has moved focus into it. Focus inside does not tell on its own: a
 * select focuses the chosen option a frame after its list starts to open,
 * and the list takes focus itself once its animation is over. Only from
 * then on does focus stay where a test puts it.
 */
async function waitUntilOpen(control: Locator): Promise<void> {
  await expect
    .poll(async () => {
      const overlay = await overlayOf(control);
      return overlay.open && overlay.focused;
    })
    .toBe(true);
}

/** Everything a screen reader can reach, as Playwright's aria snapshot. */
function accessibilityTree(page: Page): Promise<string> {
  return page.locator('body').ariaSnapshot();
}

/**
 * Focus cannot be moved into an inert dialog. With Ionic's focus trap alone it
 * would get in and be pulled back to the first or, as Playwright focuses
 * twice, the last control of the top dialog, so `focused` must be neither.
 */
async function expectFocusStaysOn(
  focused: Locator,
  target: Locator,
): Promise<void> {
  await waitUntilOpen(focused);
  await focused.focus();
  await expect(focused).toBeFocused();
  await target.focus();
  await expect(focused).toBeFocused();
  expect(await focusIsInOverlayOf(target)).toBe(false);
  // Only conclusive if Ionic had finished opening the overlay before: while
  // it opens, Ionic still moves focus, and the probe would pass or fail by
  // timing. Checked here so that such a run fails every time.
  expect((await overlayOf(focused)).open).toBe(true);
  await expect(focused).toBeFocused();
}

/**
 * Tab from the last control of the overlay on top goes on to its first, and
 * Shift+Tab from the first back to the last. Ionic pulls focus back only once
 * it has left the overlay, so with all else inert, focus must still find a
 * place to land outside instead of leaving the document.
 */
async function expectTabGoesRound(
  page: Page,
  first: Locator,
  last: Locator,
): Promise<void> {
  await last.focus();
  await page.keyboard.press(tabKey(page));
  await expect(first).toBeFocused();
  await page.keyboard.press(tabKey(page, true));
  await expect(last).toBeFocused();
}

test('Tab and Shift+Tab go round in a dialog above the page', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openTab(page, 'Beans');
  const addBean = page.getByRole('button', { name: 'Add bean' });
  await addBean.focus();
  await page.keyboard.press('Enter');
  // The bean page closes with "×" in its head.
  const close = page.getByRole('button', { name: 'Close', exact: true });
  await waitUntilOpen(close);

  await expectTabGoesRound(
    page,
    close,
    page.getByRole('button', { name: /^More fields/ }),
  );

  await page.keyboard.press('Escape');
  await expect(close).toHaveCount(0);
  await expect(addBean).toBeFocused();
});

test('Tab and Shift+Tab go round in a popover above a dialog', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);
  await openTab(page, 'Beans');
  await page.getByRole('button', { name: 'Add bean' }).click();
  const beanName = page.getByRole('textbox', {
    name: /^Name/,
    disabled: false,
  });
  await waitUntilOpen(beanName);
  // The page puts the focus on its title as it opens, and nothing takes it
  // from the name afterwards.
  await expect(
    page.getByRole('heading', { level: 1, name: 'Add bean' }),
  ).toBeFocused();
  await beanName.focus();
  await expect(beanName).toBeFocused();

  // The app's popovers, such as the download menu of a brew's flow profile,
  // need a recorded flow profile; a menu of the same kind stands in for them.
  await page.evaluate(() => {
    const content = document.createElement('ion-content');
    for (const text of ['Download XLSX', 'Download JSON']) {
      const item = Object.assign(document.createElement('ion-item'), {
        button: true,
        detail: false,
      });
      item.textContent = text;
      content.append(item);
    }
    const menu = Object.assign(document.createElement('ion-popover'), {
      isOpen: true,
    });
    menu.append(content);
    document.querySelector('ion-app')?.append(menu);
  });
  const xlsx = page.getByRole('button', { name: 'Download XLSX' });
  await waitUntilOpen(xlsx);
  await expect(beanName).toHaveCount(0);

  await expectTabGoesRound(
    page,
    xlsx,
    page.getByRole('button', { name: 'Download JSON' }),
  );

  await page.keyboard.press('Escape');
  await expect(xlsx).toHaveCount(0);
  await expect(beanName).toBeFocused();
});

test('a sheet menu keeps the page and its tab bar out of reach', async ({
  page,
}) => {
  await startWithFirstBrew(page);
  await openTab(page, 'Beans');
  const opener = await openFirstBeanCard(page);
  const name = (await opener.getAttribute('aria-label')) ?? '';
  await opener.focus();
  await page.keyboard.press('Enter');
  const entries = page.getByRole('menuitem');
  await expect(entries.first()).toBeVisible();

  // The page shows above the sheet, but neither its content nor its add
  // button and tab bar can be reached.
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(page.getByRole('button', { name, exact: true })).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Beans' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add bean' })).toHaveCount(0);
  await expectFocusStaysOn(entries.first(), behind(page, 'button', name));
  await expect(behind(page, 'button', name)).not.toBeFocused();
  // The menu is one stop for Tab, which stays in the sheet; the arrow keys
  // move between its entries.
  await entries.first().focus();
  await page.keyboard.press(tabKey(page));
  await expect(behind(page, 'button', name)).not.toBeFocused();
  await entries.first().focus();
  await page.keyboard.press('ArrowDown');
  await expect(entries.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(entries.first()).toBeFocused();
  // And go round at the ends.
  await page.keyboard.press('ArrowUp');
  await expect(entries.last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(entries.first()).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(entries).toHaveCount(0);
  await expect(page.getByRole('button', { name, exact: true })).toBeFocused();
  await expect(page.getByRole('tab', { name: 'Beans' })).toBeVisible();
});

test('the aroma sheet hides the cupping page until it closes', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await brewAction(page, 'Cupping');
  const addAromas = page.getByRole('button', { name: 'Add aromas/flavors' });
  await expect(addAromas).toBeVisible();

  // Opened from the keyboard, so Ionic knows where focus has to return.
  await addAromas.focus();
  await page.keyboard.press('Enter');
  const search = page.getByRole('searchbox', { name: 'Search flavors' });
  await expect(search).toBeVisible();

  // Only the sheet is left in the accessibility tree …
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(addAromas).toHaveCount(0);
  await expect(page.getByRole('tab', { name: 'Brews' })).toHaveCount(0);
  const tree = await accessibilityTree(page);
  expect(tree).toContain('Aromas / Flavors');
  expect(tree).not.toContain('Systematic cupping');
  expect(tree.match(/- dialog\b/g)).toHaveLength(1);

  // … while the cupping page is still open behind it, out of reach.
  const hiddenAddAromas = behind(page, 'button', 'Add aromas/flavors');
  await expect(hiddenAddAromas).toHaveCount(1);
  await expectFocusStaysOn(
    page.getByRole('button', { name: 'Close' }),
    hiddenAddAromas,
  );
  // Tab and Shift+Tab at both ends of the sheet stay out of it as well and
  // go round inside the sheet.
  await expectTabGoesRound(
    page,
    page.getByRole('button', { name: 'Close', exact: true }),
    page.getByRole('button', { name: 'Add aroma', exact: true }),
  );
  expect(await focusIsInOverlayOf(hiddenAddAromas)).toBe(false);

  await page.keyboard.press('Escape');
  await expect(search).toHaveCount(0);
  await expect(addAromas).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('a sheet hides the brew form, also where the form shows above it', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);
  const groundCoffee = brewField(page, 'Dose (g)');
  await expect(groundCoffee).toBeVisible();

  const options = page.getByRole('button', { name: 'Brew options' });
  await options.focus();
  await page.keyboard.press('Enter');
  const connectPressure = page.getByRole('button', {
    name: 'Connect pressure',
  });
  await expect(connectPressure).toBeVisible();

  // The sheet covers half of the screen; the brew form still shows above it
  // but is out of the accessibility tree.
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(groundCoffee).toHaveCount(0);
  const tree = await accessibilityTree(page);
  expect(tree).toContain('Connect scale');
  expect(tree).not.toContain('Dose');
  await expectFocusStaysOn(
    connectPressure,
    behind(page, 'textbox', 'Dose (g)'),
  );
  // With one sheet size the drag handle cannot change anything: it is no
  // control and hidden from screen readers.
  await expect(
    page.getByRole('button', { name: 'Resize dialog', exact: true }),
  ).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(connectPressure).toHaveCount(0);
  await expect(options).toBeFocused();
  await expect(groundCoffee).toBeVisible();

  // A tap on the form's Back button above the sheet only closes the sheet.
  await page.keyboard.press('Enter');
  await waitUntilOpen(connectPressure);
  const back = behind(page, 'button', 'Back');
  await expect(back).toHaveCount(1);
  const box = (await back.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(connectPressure).toHaveCount(0);
  await expect(groundCoffee).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('a sheet that ends above the bar of a brew leaves that alone in reach', async ({
  page,
}) => {
  await page.clock.install({ time: BREW_TEST_START });
  await startWithFirstBrew(page, BREW_TEST_START);
  await openAddBrew(page);
  const keys = brewBar(page).getByRole('button');
  const groundCoffee = brewField(page, 'Dose (g)');
  await expect(groundCoffee).toBeVisible();

  // No screen has such a sheet yet. One that is opened with the same properties
  // stands in for it.
  await page.evaluate(() => {
    const sheet = Object.assign(document.createElement('ion-modal'), {
      breakpoints: [0, 1],
      initialBreakpoint: 1,
      handleBehavior: 'none',
      focusTrap: false,
      endsAbove: document.querySelector('ion-modal app-brew-bar'),
      isOpen: true,
    });
    for (const name of ['Close view', 'Set now']) {
      const button = document.createElement('button');
      button.textContent = name;
      sheet.append(button);
    }
    document.querySelector('ion-app')?.append(sheet);
  });
  const close = page.getByRole('button', { name: 'Close view' });
  const set = page.getByRole('button', { name: 'Set now' });
  await waitUntilOpen(close);

  // The form is still a dialog in the tree, with nothing in it but its bar.
  await expect(page.getByRole('dialog')).toHaveCount(2);
  await expect(keys.last()).toBeVisible();
  await expect(groundCoffee).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Brew options' })).toHaveCount(
    0,
  );

  // From the end of the sheet Tab goes on to the bar, and from there to the
  // sheet; Shift+Tab goes the same way back.
  await set.focus();
  await page.keyboard.press(tabKey(page));
  await expect(keys.first()).toBeFocused();
  await keys.last().focus();
  await page.keyboard.press(tabKey(page));
  await expect(close).toBeFocused();
  await page.keyboard.press(tabKey(page, true));
  await expect(keys.last()).toBeFocused();
  await keys.first().focus();
  await page.keyboard.press(tabKey(page, true));
  await expect(set).toBeFocused();

  await page.keyboard.press('Escape');
  await expect(close).toHaveCount(0);
  await expect(groundCoffee).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

test('three dialogs stacked at first start are peeled off one by one', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByRole('button', { name: "Don't activate" }).click();
  await page.getByRole('button', { name: 'Set up' }).click();
  const welcome = page.getByRole('heading', { level: 1, name: 'First bean' });
  const addBean = page.getByRole('button', { name: 'Add bean' });
  await addBean.focus();
  await page.keyboard.press('Enter');

  const beanName = page.getByRole('textbox', {
    name: /^Name/,
    disabled: false,
  });
  await expect(beanName).toBeVisible();
  await expect(welcome).toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(1);

  // The roast style opens a sheet above the bean page.
  const roastType = page.getByRole('button', { name: /^Roast style/ });
  await roastType.focus();
  await page.keyboard.press('Enter');
  const choices = page.getByRole('dialog', { name: 'Roast style' });
  await expect(choices).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(1);
  await expect(beanName).toHaveCount(0);
  await expect(welcome).toHaveCount(0);
  const unknown = page.getByRole('radio', { name: 'Unknown' });
  await expectFocusStaysOn(unknown, behind(page, 'textbox', /^Name/));

  await page.keyboard.press('Escape');
  await expect(choices).toHaveCount(0);
  await expect(roastType).toBeFocused();
  await expect(beanName).toBeVisible();
  await expect(welcome).toHaveCount(0);

  await page.keyboard.press('Escape');
  await expect(beanName).toHaveCount(0);
  // Once the form has closed, the welcome dialog leads on to the next step,
  // whose heading takes the focus over from Add bean.
  await expect(
    page.getByRole('heading', { level: 1, name: 'First preparation' }),
  ).toBeFocused();
  await expect(page.getByRole('dialog')).toHaveCount(1);
});

/**
 * Opens an Ionic alert as the app's alert services do, without the steps
 * that lead to one of them.
 */
async function presentAlert(page: Page, buttons: string[]): Promise<void> {
  await page.evaluate(async (buttonTexts) => {
    const alert: HTMLElement & { present?: () => Promise<void> } =
      Object.assign(document.createElement('ion-alert'), {
        header: 'Data update incomplete',
        message: 'Some entries could not be updated.',
        buttons: buttonTexts,
      });
    document.querySelector('ion-app')?.append(alert);
    await alert.present?.();
  }, buttons);
}

test('TalkBack reaches title and message of an alert one by one', async ({
  page,
}) => {
  await startWithSkippedFirstRun(page);

  await presentAlert(page, ['OK']);
  const alert = page.getByRole('alertdialog', {
    name: 'Data update incomplete',
  });
  const title = alert.getByRole('heading', { name: 'Data update incomplete' });
  const message = alert.getByText('Some entries could not be updated.');
  // Focusable themselves: TalkBack reads text in the focusable wrapper only
  // as part of the wrapper, which skips it.
  await expect(title).toHaveAttribute('tabindex', '-1');
  await expect(message).toHaveAttribute('tabindex', '-1');
  // Ionic focuses the only button; the alert is read from its title instead.
  await expect(title).toBeFocused();
  // It cannot be operated, so no focus ring marks it.
  await expect(title).toHaveCSS('outline-style', 'none');
  await page.keyboard.press(tabKey(page));
  await expect(alert.getByRole('button', { name: 'OK' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(alert).toHaveCount(0);

  await presentAlert(page, ['No', 'Yes']);
  await expect(title).toHaveAttribute('tabindex', '-1');
  // A question keeps focus on the wrapper, which is named after the title.
  await expect(alert).toBeFocused();
});

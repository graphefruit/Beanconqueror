import type { Locator, Page } from '@playwright/test';

import { expect, test } from './fixtures';
import { settle } from './support/axe';
import { contrast, firstColour } from './support/colour';
import { startWithSkippedFirstRun } from './support/first-run';
import { showScreen } from './support/navigation';
import { openSettings, switchOn } from './support/settings';

/**
 * The basic form controls stay operable by role and expose their state to
 * assistive technology: radios report checked, sliders move with the arrow
 * keys, and text fields have a visible label. The required bean name, the
 * favourites switch of the bean filter and the settings checkboxes are checked
 * by their unit tests. In light and dark, every state of a
 * control stands out from its surroundings (WCAG 1.4.11, 3:1) and the choice
 * is never marked by colour alone.
 */

/**
 * Ionic's scroll assist briefly shows a disabled copy of a focused input with
 * the same name; the user only ever types into the enabled one.
 */
function textField(page: Page, name: string | RegExp) {
  return page.getByRole('textbox', { name, disabled: false });
}

async function openAddBean(page: Page): Promise<void> {
  await page.getByRole('tab', { name: 'Beans' }).click();
  await page.getByRole('button', { name: 'Add bean' }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
}

async function setDark(page: Page, dark: boolean): Promise<void> {
  await page.evaluate(
    (on) => document.documentElement.classList.toggle('ion-palette-dark', on),
    dark,
  );
}

/**
 * Label, track and pill colours of a segment button; the segment draws the
 * track. The tab role sits on the native button inside the host's shadow root,
 * next to the pill.
 */
async function segmentColours(tab: Locator) {
  const values = await tab.evaluate((native) => {
    const host = (native.getRootNode() as ShadowRoot).host;
    const pill = host.shadowRoot!.querySelector(
      '.segment-button-indicator-background',
    )!;
    const pillStyle = getComputedStyle(pill);
    const hostStyle = getComputedStyle(host);
    return {
      label: hostStyle.color,
      track: getComputedStyle(host.closest('ion-segment')!).backgroundColor,
      pill: pillStyle.backgroundColor,
      pillShown: getComputedStyle(pill.parentElement!).opacity,
    };
  });
  return {
    label: firstColour(values.label),
    track: firstColour(values.track),
    pill: firstColour(values.pill),
    pillShown: values.pillShown === '1',
  };
}

test.beforeEach(async ({ page }) => {
  await startWithSkippedFirstRun(page);
});

test('a segment marks the picked option as checked, and the arrow keys move it', async ({
  page,
}) => {
  await openAddBean(page);

  const types = page.getByRole('radiogroup', { name: 'Roast type' });
  const filter = types.getByRole('radio', { name: 'Filter' });
  await expect(filter).not.toBeChecked();
  await filter.click();
  await expect(filter).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(types.getByRole('radio', { name: 'Espresso' })).toBeChecked();
  await expect(filter).not.toBeChecked();
});

test('the bean page labels its fields and rates with stars on the scale 5', async ({
  page,
}) => {
  await openAddBean(page);

  const name = textField(page, /^Name/);
  await expect(name).toBeVisible();
  // The label is shown on screen, not only exposed to screen readers.
  await expect(page.getByText('Name', { exact: true })).toBeVisible();

  // On the scale 5 the rating is five stars; the arrow keys move it.
  const rating = page.getByRole('radiogroup', { name: 'Rating' });
  await rating.getByRole('radio', { name: '2 of 5' }).click();
  await expect(rating.getByRole('radio', { name: '2 of 5' })).toBeChecked();
  await page.keyboard.press('ArrowRight');
  await expect(rating.getByRole('radio', { name: '3 of 5' })).toBeChecked();
  await expect(rating.getByRole('radio', { name: '2 of 5' })).not.toBeChecked();
});

for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';

  test(`the chosen segment is a filled pill on the track (${theme})`, async ({
    page,
  }) => {
    // The lists and the fields have no segments of Ionic any more;
    // the cards of the statistics still switch between list and preview.
    await showScreen(page, '/home/profile/statistic/beans/customize');
    await setDark(page, dark);
    const chosen = page.getByRole('tab', { name: 'Cards', exact: true });
    const other = page.getByRole('tab', { name: 'Preview', exact: true });
    await expect(chosen).toHaveAttribute('aria-selected', 'true');

    const selected = await segmentColours(chosen);
    const unselected = await segmentColours(other);
    expect(selected.pillShown).toBe(true);
    expect(unselected.pillShown).toBe(false);
    expect(contrast(selected.label, selected.pill)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(unselected.label, unselected.track)).toBeGreaterThanOrEqual(
      4.5,
    );
    // Not by the colour of its word alone: the area behind it stands out.
    expect(contrast(selected.pill, selected.track)).toBeGreaterThanOrEqual(3);
  });

  test(`choice sheet radios show both states against the sheet (${theme})`, async ({
    page,
  }) => {
    await openAddBean(page);
    await setDark(page, dark);
    await page.getByRole('button', { name: /^Roast style/ }).click();
    await expect(
      page.getByRole('dialog', { name: 'Roast style' }),
    ).toBeVisible();
    // The content is slotted into the dialog: it is found on the page.
    await expect(page.getByRole('radio', { name: 'Unknown' })).toBeChecked();

    // The ring of a radio is drawn in its shadow root; the surface is the
    // first background behind it that is not transparent.
    const ring = (name: string) =>
      page.getByRole('radio', { name }).evaluate((radio) => {
        const host = radio.closest('ion-radio') ?? radio;
        const icon = host.shadowRoot?.querySelector('.radio-icon') ?? host;
        let node: Element | null = icon;
        let surface = '';
        while (node && !surface) {
          const colour = getComputedStyle(node).backgroundColor;
          if (colour !== 'rgba(0, 0, 0, 0)' && colour !== 'transparent') {
            surface = colour;
          }
          const root = node.getRootNode();
          node =
            node.parentElement ??
            (root instanceof ShadowRoot ? root.host : null);
        }
        return { ring: getComputedStyle(icon).borderTopColor, surface };
      });
    const checked = await ring('Unknown');
    const unchecked = await ring('Cinnamon Roast');
    for (const state of [checked, unchecked]) {
      expect(
        contrast(firstColour(state.ring), firstColour(state.surface)),
      ).toBeGreaterThanOrEqual(3);
    }
    expect(checked.ring).not.toEqual(unchecked.ring);
  });
}

test('a field keeps its place as a long name is left, and what is pressed then reacts', async ({
  page,
}) => {
  await openAddBean(page);
  await textField(page, /^Name/).fill(
    'Ethiopia Gesha Village Lot 74 Anaerobic Natural',
  );
  const roastType = page.getByRole('button', { name: /^Roast style/ });
  await roastType.scrollIntoViewIfNeeded();
  await settle(page);
  const before = (await roastType.boundingBox())!;

  // Held as long as a finger or a hand holds it: the press takes the focus from the name.
  await page.mouse.move(before.x + 40, before.y + before.height / 2);
  await page.mouse.down();
  await expect(textField(page, /^Name/)).not.toBeFocused();
  expect(await roastType.boundingBox()).toEqual(before);
  await page.mouse.up();

  await expect(page.getByRole('radio', { name: /Cinnamon/ })).toBeVisible();
});

for (const dark of [false, true]) {
  const theme = dark ? 'dark' : 'light';

  test(`a field shows its edge, and a ring in its place while it has the focus (${theme})`, async ({
    page,
  }) => {
    await openAddBean(page);
    await setDark(page, dark);

    const name = textField(page, /^Name/);
    const drawn = () =>
      name.evaluate((field) => {
        const box = getComputedStyle(field.closest('app-cell')!);
        return {
          edge: box.borderTopColor,
          ring: box.outlineStyle === 'solid' ? box.outlineColor : '',
          surface: box.backgroundColor,
        };
      });
    await name.blur();
    const { edge, ring, surface } = await drawn();
    const ground = firstColour(surface);
    expect(ring).toBe('');
    expect(contrast(firstColour(edge, ground), ground)).toBeGreaterThanOrEqual(
      3,
    );

    await name.focus();
    await expect.poll(async () => (await drawn()).ring).not.toBe('');
    expect(
      contrast(firstColour((await drawn()).ring, ground), ground),
    ).toBeGreaterThanOrEqual(3);
  });
}

test('a switch shows its track, its knob and whether it is on in high contrast', async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await openSettings(page, 'General');
  const water = page.getByRole('switch', { name: /^Water/ });
  const drawn = () =>
    water.evaluate((control) => {
      const host = control.closest('ion-toggle')!;
      const style = (part: string) =>
        getComputedStyle(host.shadowRoot!.querySelector(`[part=${part}]`)!);
      return {
        edge: style('track').outlineStyle,
        track: style('track').backgroundColor,
        knob: style('handle').backgroundColor,
      };
    });
  const seen = [];
  for (const checked of [false, true]) {
    await expect(water).toBeChecked({ checked });
    await expect
      .poll(async () => {
        const { edge, track, knob } = await drawn();
        return edge === 'solid' && track !== knob;
      })
      .toBe(true);
    seen.push((await drawn()).track);
    if (!checked) {
      await switchOn(water);
    }
  }
  expect(seen[1]).not.toBe(seen[0]);
});

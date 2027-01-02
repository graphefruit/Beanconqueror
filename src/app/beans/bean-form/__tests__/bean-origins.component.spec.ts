import { TestBed } from '@angular/core/testing';

import { BeanManageParameter } from '../../../../classes/parameter/beanManageParameter';
import { QuestionSheetComponent } from '../../../../components/ui/question-sheet/question-sheet.component';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { BeanOriginsComponent } from '../bean-origins.component';

const KENYA = {
  country: 'Kenya',
  region: 'Kiambu',
  variety: 'SL28',
  processing: 'washed',
} as IBeanInformation;
const ETHIOPIA = { country: 'Ethiopia', region: 'Guji' } as IBeanInformation;

/** The switches of a new installation, origin on. */
function factory(): BeanManageParameter {
  return new BeanManageParameter();
}

describe('BeanOriginsComponent', () => {
  let harness: BeanPageHarness;
  let emitted: { origins: IBeanInformation[][]; mix: string[] };

  beforeEach(async () => {
    harness = new BeanPageHarness();
    await harness.setUp({
      BEANS: [
        {
          name: 'Stored',
          config: { uuid: 'stored', unix_timestamp: 1 },
          bean_information: [{ country: 'Kenia' }, { country: 'Kenia' }],
        },
      ],
    });
  });

  async function show(inputs: Record<string, unknown>) {
    const fixture = TestBed.createComponent(BeanOriginsComponent);
    emitted = { origins: [], mix: [] };
    fixture.componentRef.setInput('set', factory());
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    // As the page does: what is emitted comes back as the input.
    fixture.componentInstance.originsChange.subscribe((origins) => {
      emitted.origins.push(origins);
      fixture.componentRef.setInput('origins', origins);
    });
    fixture.componentInstance.mixChange.subscribe((mix) => {
      emitted.mix.push(mix);
      fixture.componentRef.setInput('mix', mix);
    });
    const element = fixture.nativeElement as HTMLElement;
    document.body.append(element);
    const render = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await render();
    const click = async (text: string) => {
      const button = [...element.querySelectorAll('button')].find((each) =>
        each.textContent?.includes(text),
      );
      if (!button) {
        throw new Error(`No button "${text}"`);
      }
      button.click();
      await render();
      // The question is answered after a turn.
      await new Promise((resolve) => setTimeout(resolve));
      await render();
    };
    /** Types into the field `key` of the first origin. */
    const type = async (key: string, text: string) => {
      const field = element.querySelector<HTMLInputElement>(
        `[id$="-0-${key}"] input`,
      );
      field.value = text;
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await render();
    };
    const set = (changed: Record<string, unknown>) =>
      Object.entries(changed).forEach(([name, value]) =>
        fixture.componentRef.setInput(name, value),
      );
    return { element, render, click, type, set };
  }

  const labels = (element: HTMLElement) =>
    [...element.querySelectorAll('app-cell label > span:first-child')].map(
      (label) => label.textContent?.trim(),
    );

  it('shows one origin as a grid with four details behind "More details · 4"', async () => {
    const { element, click } = await show({
      origins: [KENYA],
      mix: 'SINGLE_ORIGIN',
    });

    expect(labels(element)).toEqual([
      'Country',
      'Region',
      'Variety',
      'Processing',
    ]);
    expect(element.textContent).toContain('More details');
    await click('More details');
    expect(labels(element)).toEqual([
      'Country',
      'Region',
      'Variety',
      'Processing',
      'Elevation',
      'Harvested',
      'Farm',
      'Farmer',
    ]);
  });

  it('opens and folds anew once another part of the page changed the mix', async () => {
    const { element, render, click, set } = await show({
      part: 'origins',
      origins: [KENYA],
      mix: 'BLEND',
    });
    await click('Add another origin');
    await click('More details');

    set({ mix: 'SINGLE_ORIGIN', origins: [KENYA] });
    await render();
    set({ mix: 'BLEND' });
    await render();
    // The one origin that is left is open, and the next one starts folded.
    expect(labels(element)).toContain('Country');
    await click('Add another origin');
    expect(labels(element)).not.toContain('Elevation');
  });

  it('keeps a detail typed into in its place until the details close', async () => {
    const { element, render, click } = await show({
      origins: [KENYA],
      mix: 'SINGLE_ORIGIN',
    });
    await click('More details');
    const farm = element.querySelector<HTMLInputElement>(
      '[id$="-0-farm"] input',
    );
    farm.value = 'Gatomboya';
    farm.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    const open = [
      'Country',
      'Region',
      'Variety',
      'Processing',
      'Elevation',
      'Harvested',
      'Farm',
      'Farmer',
    ];
    expect(labels(element)).toEqual(open);
    await click('More details');
    await click('More details');
    expect(labels(element)).toEqual([
      'Country',
      'Region',
      'Variety',
      'Processing',
      'Farm',
      'Elevation',
      'Harvested',
      'Farmer',
    ]);
  });

  it('keeps a detail emptied in the grid there, one emptied in "More details" goes back', async () => {
    const { element, click, type } = await show({
      origins: [KENYA],
      mix: 'SINGLE_ORIGIN',
    });
    await click('More details');
    await type('farm', 'Gatomboya');
    await type('farmer', 'Cooperative');
    await type('farmer', '');
    await click('More details');

    const closed = ['Country', 'Region', 'Variety', 'Processing', 'Farm'];
    expect(labels(element)).toEqual(closed);
    await type('farm', '');
    expect(labels(element)).toEqual(closed);
  });

  it('keeps the share of a blend switched off in the bean fields while it is typed anew', async () => {
    const { element, type } = await show({
      set: { ...factory(), percentage: false },
      origins: [{ ...KENYA, percentage: 60 }],
      mix: 'BLEND',
    });
    const before = labels(element);
    expect(before[0]).toBe('Percentage');

    await type('percentage', '');
    expect(labels(element)).toEqual(before);
    await type('percentage', '55');
    expect(emitted.origins.at(-1)?.[0].percentage).toBe(55);
  });

  it('suggests own and known countries in the country field', async () => {
    const { element, render } = await show({
      origins: [{} as IBeanInformation],
      mix: 'SINGLE_ORIGIN',
    });
    await new Promise((resolve) => setTimeout(resolve));
    const country = element.querySelector<HTMLInputElement>(
      '[id$="-0-country"] input',
    );
    expect(country?.getAttribute('role')).toBe('combobox');

    country?.focus();
    country.value = 'ken';
    country.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    const options = [...element.querySelectorAll('[role="option"]')].map(
      (option) => option.textContent?.replace(/\s+/g, ' ').trim(),
    );
    expect(options[0]).toContain('Kenia');
    expect(options.some((option) => option?.startsWith('Kenya'))).toBeTrue();
  });

  it('asks before a single origin drops an origin with values, and keeps both when declined', async () => {
    harness.form.asked.atOnce = 'keep';
    const { click, element } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
    });
    const asked = spyOn(QuestionSheetComponent, 'ask').and.callThrough();

    await click('Single Origin');
    await new Promise((resolve) => setTimeout(resolve));

    expect(asked).toHaveBeenCalledTimes(1);
    const [, question] = asked.calls.mostRecent().args;
    expect(question.title).toBe('Remove 1 origin?');
    expect(question.text).toBe('Ethiopia · Guji');
    expect(question.answers.map(({ text }) => text)).toEqual([
      'Cancel',
      'Remove origin',
    ]);
    expect(
      element
        .querySelector('app-segment [aria-checked="true"]')
        ?.textContent?.trim(),
    ).toBe('Blend');
    expect(emitted.origins).toEqual([]);
    expect(emitted.mix).toEqual([]);
  });

  it('drops the origin once the question is answered', async () => {
    harness.form.asked.atOnce = 'remove';
    const { click } = await show({ origins: [KENYA, ETHIOPIA], mix: 'BLEND' });

    await click('Single Origin');
    await new Promise((resolve) => setTimeout(resolve));

    expect(emitted.mix).toEqual(['SINGLE_ORIGIN']);
    expect(emitted.origins).toEqual([[KENYA]]);
  });

  it('offers a stored bean of several origins to keep them as a blend, showing all', async () => {
    const { element, click } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'UNKNOWN',
    });

    expect(element.textContent).toContain('2 origins – keep as a blend?');
    expect(element.textContent).toContain('not given');
    expect(element.querySelectorAll('.origin-head').length).toBe(2);
    await click('Keep as a blend');

    expect(emitted.mix).toEqual(['BLEND']);
    expect(emitted.origins).toEqual([[KENYA, ETHIOPIA]]);
  });

  it('shows the prices with two decimals, and one being typed as it is typed', async () => {
    const { element, render } = await show({
      origins: [{ country: 'Kenya', purchasing_price: 14.2, fob_price: 9.8 }],
      mix: 'SINGLE_ORIGIN',
    });
    const field = (key: string) =>
      element.querySelector<HTMLInputElement>(`[id$="-0-${key}"] input`);
    expect([field('purchasing_price').value, field('fob_price').value]).toEqual(
      ['14.20', '9.80'],
    );

    field('fob_price').value = '7.5';
    field('fob_price').dispatchEvent(new Event('input', { bubbles: true }));
    await render();
    expect(emitted.origins.at(-1)?.[0].fob_price).toBe(7.5);
  });

  it('sums the shares of a blend and gives a new origin the share missing', async () => {
    const { element, click } = await show({
      origins: [
        { ...KENYA, percentage: 60 },
        { ...ETHIOPIA, percentage: 30 },
      ],
      mix: 'BLEND',
    });

    const shares = element.querySelector('.shares');
    expect(shares?.getAttribute('role')).toBe('status');
    expect(
      [...shares.querySelectorAll('.piece')].map((piece) => piece.textContent),
    ).toEqual(['Shares 90 %', '10 % missing']);
    await click('Add another origin');

    expect(emitted.origins.at(-1)?.at(-1)?.percentage).toBe(10);
  });

  it('removes an origin at once and brings it back with "Undo"', async () => {
    harness.undo.and.resolveTo(true);
    const { element, click, render } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
    });
    // Open the second origin.
    element.querySelectorAll<HTMLButtonElement>('.origin-head')[1].click();
    await render();

    await click('Remove origin');

    expect(harness.undo).toHaveBeenCalled();
    expect(emitted.origins.at(-2)?.length).toBe(1);
    expect(emitted.origins.at(-1)).toEqual([KENYA, ETHIOPIA]);
  });

  it('gives the origin moving up after a removal its own details, closed', async () => {
    harness.undo.and.resolveTo(false);
    const { element, click, render } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
    });
    const openFirst = async () => {
      element.querySelector<HTMLButtonElement>('.origin-head').click();
      await render();
    };
    await openFirst();
    const closed = labels(element);
    await click('More details');
    expect(labels(element).length).toBeGreaterThan(closed.length);

    await click('Remove origin');
    await openFirst();

    expect(emitted.origins.at(-1)).toEqual([ETHIOPIA]);
    expect(labels(element)).toEqual(closed);
  });

  it('copies an origin below it', async () => {
    const { click } = await show({ origins: [KENYA], mix: 'BLEND' });

    await click('Copy origin');

    expect(emitted.origins.at(-1)).toEqual([KENYA, KENYA]);
  });

  it('reads typed numbers with the grouping of the app language', async () => {
    const { element, render } = await show({
      origins: [{ ...KENYA }],
      mix: 'BLEND',
    });
    const share = element.querySelector<HTMLInputElement>(
      '[id$="-0-percentage"] input',
    );
    share.value = '1,000';
    share.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    expect(emitted.origins.at(-1)?.[0].percentage).toBe(1000);
  });

  it('keeps typed shares as numbers', async () => {
    const { element, render } = await show({
      origins: [{ ...KENYA }],
      mix: 'BLEND',
    });
    const share = element.querySelector<HTMLInputElement>(
      '[id$="-0-percentage"] input',
    );
    share.value = '12,5';
    share.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    expect(emitted.origins.at(-1)?.[0].percentage).toBe(12.5);
    expect(share.value).toBe('12,5');
  });

  it('shows the harvest of a green bean in the grid, without mix and share', async () => {
    const { element } = await show({
      origins: [{ ...KENYA, percentage: 100 }],
      green: true,
    });

    expect(labels(element)).toEqual([
      'Country',
      'Region',
      'Variety',
      'Processing',
      'Harvested',
    ]);
    expect(element.querySelector('app-segment')).toBeNull();
  });

  it('shows only the fields from "More fields" of each origin, named by it', async () => {
    const { element } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
      part: 'fields',
      fields: ['certification'],
    });

    expect(labels(element)).toEqual([
      'Origin 1 · Bean certification',
      'Origin 2 · Bean certification',
    ]);
  });

  it('types into the origin just added, keeping the one before', async () => {
    const { element, click, render } = await show({
      origins: [{} as IBeanInformation],
      mix: 'SINGLE_ORIGIN',
    });
    await click('Blend');
    await click('Add another origin');
    const country = element.querySelector<HTMLInputElement>(
      '[id$="-1-country"] input',
    );
    country.value = 'Eth';
    country.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    expect(emitted.origins.at(-1)?.length).toBe(2);
    expect(emitted.origins.at(-1)?.[1].country).toBe('Eth');
    expect(element.querySelectorAll('.origin-head').length).toBe(2);
  });

  it('shows several origins of a stored bean as closed rows that name them', async () => {
    const { element } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
    });

    const heads = [...element.querySelectorAll('.origin-head')];
    expect(heads.map((head) => head.getAttribute('aria-expanded'))).toEqual([
      'false',
      'false',
    ]);
    const pieces = [...heads[1].querySelectorAll('.piece')].map(
      (piece) => piece.textContent,
    );
    expect(pieces.slice(0, 2)).toEqual(['Ethiopia', 'Guji']);
    expect(element.querySelector('app-cell')).toBeNull();
  });

  it('names an open origin of a list and what its buttons act on by its head', async () => {
    const { element, render } = await show({
      origins: [KENYA, ETHIOPIA],
      mix: 'BLEND',
    });
    element.querySelectorAll<HTMLButtonElement>('.origin-head')[1].click();
    await render();

    const group = element.querySelector('.origin');
    const head = element.querySelectorAll('.origin-head')[1];
    expect(group?.getAttribute('role')).toBe('group');
    expect(group?.getAttribute('aria-labelledby')).toBe(head.id);
    const actions = [...group.querySelectorAll('.actions button')];
    expect(
      actions.map((button) => button.getAttribute('aria-describedby')),
    ).toEqual([head.id, head.id]);
  });

  it('shows a stored bean without origins one empty origin to fill in', async () => {
    const { element, render } = await show({
      origins: [],
      mix: 'SINGLE_ORIGIN',
    });
    const country = element.querySelector<HTMLInputElement>(
      '[id$="-0-country"] input',
    );
    expect(country).not.toBeNull();

    country.value = 'Kenya';
    country.dispatchEvent(new Event('input', { bubbles: true }));
    await render();

    expect(emitted.origins.at(-1)).toEqual([{ country: 'Kenya' } as never]);
  });
});

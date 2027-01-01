import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IBeanInformation } from '../../../../interfaces/bean/iBeanInformation';
import { ingestBean } from '../../../../stores/beans/bean.store';
import { ingestGreenBean } from '../../../../stores/green-beans/green-bean.store';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { BeanFormComponent } from '../bean-form.component';

/**
 * The origins of a blend in their group and, for the fields switched off, a
 * second time in "More fields": one part removes or copies an origin, the
 * other one shows what is stored of it now.
 */
describe('BeanFormComponent with the price of an origin in "More fields"', () => {
  let harness: BeanPageHarness;
  let page: BeanFormComponent;
  let element: HTMLElement;
  let render: () => Promise<void>;

  beforeEach(async () => {
    harness = new BeanPageHarness();
    await harness.setUp({ BEANS: [] });
  });

  afterEach(() => element.remove());

  /** The page of a blend of `origins`, everything on it unfolded. */
  async function open(origins: Partial<IBeanInformation>[]): Promise<void> {
    ({ page, element, render } = await harness.open({
      bean: ingestBean(
        JSON.stringify({
          name: 'House blend',
          beanMix: 'BLEND',
          config: { uuid: 'blend', unix_timestamp: 1 },
          bean_information: origins,
        }),
      ),
    }));
    await BeanPageHarness.unfold(element, render);
  }

  const price = (index: number) =>
    element.querySelector<HTMLInputElement>(
      `#bean-form-more [id$="-${index}-purchasing_price"] input`,
    );
  const prices = () => [0, 1, 2].map((index) => price(index)?.value);
  const stored = () =>
    page.draft().bean_information.map((origin) => origin.purchasing_price);

  async function type(index: number, text: string): Promise<void> {
    price(index).value = text;
    price(index).dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }

  /** "Copy origin" or "Remove origin" of the first origin. */
  async function press(action: string): Promise<void> {
    [...element.querySelectorAll<HTMLElement>('.origin .actions button')]
      .find((button) => button.textContent?.trim() === action)
      ?.click();
    await render();
    await BeanPageHarness.unfold(element, render);
  }

  it('shows the price stored for each origin once another one is removed', async () => {
    await open([{ country: 'Brazil' }, { country: 'Kenya' }]);
    await type(0, '5.20');
    await type(1, '3.10');
    expect(prices()).toEqual(['5.20', '3.10', undefined]);

    await press('Remove origin');
    expect(stored()).toEqual([3.1]);
    expect(prices()).toEqual(['3.1', undefined, undefined]);

    // Without its last origin the bean shows an empty one, with no price.
    await press('Remove origin');
    expect(stored()).toEqual([]);
    expect(prices()).toEqual(['', undefined, undefined]);
  });

  it('shows the price stored for each origin once one is copied', async () => {
    await open([{ country: 'Brazil' }, { country: 'Kenya' }]);
    await type(0, '5.20');
    await type(1, '3.10');

    await press('Copy origin');
    expect(stored()).toEqual([5.2, 5.2, 3.1]);
    expect(prices()).toEqual(['5.20', '5.2', '3.1']);
  });

  it('keeps a price as it is typed, also for a bean stored without origins', async () => {
    await open([]);
    for (const text of ['0', '0.', '4.', '4.50']) {
      await type(0, text);
      expect(price(0).value).toBe(text);
    }
    expect(stored()).toEqual([4.5]);
  });
});

/**
 * A field of an origin that shows for the value it holds: a detail, or one
 * switched off in the bean fields as the price is. Emptied to type another
 * value it stays where it is.
 */
describe('BeanFormComponent with a field of an origin typed anew', () => {
  let harness: BeanPageHarness;
  let page: BeanFormComponent;
  let element: HTMLElement;
  let render: () => Promise<void>;

  beforeEach(() => {
    harness = new BeanPageHarness();
  });

  afterEach(() => element.remove());

  /** The page of a stored bean or green bean with these `origins`. */
  async function open(
    collection: 'BEANS' | 'GREEN_BEANS',
    origins: Partial<IBeanInformation>[],
  ): Promise<void> {
    const entry = {
      name: 'Kiambu',
      ...(origins.length > 1 ? { beanMix: 'BLEND' } : {}),
      config: { uuid: 'kiambu', unix_timestamp: 1 },
      bean_information: origins,
    };
    const stored = JSON.stringify(entry);
    await harness.setUp({ [collection]: [entry] });
    ({ page, element, render } = await harness.open(
      collection === 'BEANS'
        ? { bean: ingestBean(stored) }
        : { kind: 'green', greenBean: ingestGreenBean(stored) },
    ));
  }

  const field = (key: string, part = '.origin') =>
    element.querySelector<HTMLInputElement>(
      `${part} [id$="-${key}"] :is(input, textarea)`,
    );
  /** The fields of the origin that is open, by their places. */
  const places = () =>
    [...element.querySelectorAll('.origin app-cell')].map((cell) =>
      cell.id.split('-').at(-1),
    );

  async function type(input: HTMLInputElement, text: string): Promise<void> {
    input.value = text;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await render();
  }

  const press = async (button: HTMLElement) => {
    button.click();
    await render();
  };

  const ANEW: [keyof IBeanInformation, string[], string | number][] = [
    ['elevation', ['', '1', '1900'], '1900'],
    ['purchasing_price', ['', '0', '0.8'], 0.8],
  ];
  for (const collection of ['BEANS', 'GREEN_BEANS'] as const) {
    for (const [key, texts, stored] of ANEW) {
      it(`keeps ${key} of ${collection} in its place, and the cursor in it, until the new value is typed`, async () => {
        await open(collection, [
          { country: 'Kenya', elevation: '1700', purchasing_price: 4.5 },
        ]);
        const before = places();
        const input = field(key);
        input.focus();

        for (const text of texts) {
          await type(input, text);
          expect(places()).withContext(`"${text}"`).toEqual(before);
          expect(document.activeElement).withContext(`"${text}"`).toBe(input);
        }
        await page.save();
        const [origin] = harness.db.entry<IBean>(
          collection,
          'kiambu',
        ).bean_information;
        expect(origin[key]).toBe(stored);
      });
    }
  }

  it('keeps an emptied price while "More fields" is typed into and once another origin is removed', async () => {
    await open('BEANS', [
      { country: 'Brazil' },
      { country: 'Kenya', purchasing_price: 4.5 },
    ]);
    const heads = () =>
      element.querySelectorAll<HTMLButtonElement>('.origin-head');
    await press(heads()[1]);
    await type(field('purchasing_price'), '');

    // A field of "More fields" shows in the origin as long as it holds a value.
    await press(element.querySelector('[aria-controls="bean-form-more"]'));
    const certification = field('1-certification', '#bean-form-more');
    await type(certification, 'Fairtrade');
    expect(places()).toContain('purchasing_price');
    await type(certification, '');
    expect(places()).toContain('purchasing_price');
    expect(places()).not.toContain('certification');

    await press(heads()[1]);
    await press(heads()[0]);
    await press(element.querySelector('.origin .remove'));
    await press(heads()[0]);
    expect(field('country').value).toBe('Kenya');
    expect(places()).toContain('purchasing_price');
  });
});

/**
 * The mix and the origins have a switch each. A new installation of 8.x had
 * the mix on and the origins off, and an update keeps that.
 */
describe('BeanFormComponent with the mix and the origins switched one by one', () => {
  let harness: BeanPageHarness;
  let page: BeanFormComponent;
  let element: HTMLElement;
  let render: () => Promise<void>;

  afterEach(() => element.remove());

  async function open(
    mix: boolean,
    origins: boolean,
    inputs?: Record<string, unknown>,
  ): Promise<void> {
    const entry = {
      name: 'Kiambu',
      config: { uuid: 'kiambu', unix_timestamp: 1 },
      bean_information: [{ country: 'Kenya' }],
    };
    harness = new BeanPageHarness();
    await harness.setUp({ BEANS: [entry] });
    const settings = new Settings();
    settings.bean_manage_parameters.beanMix = mix;
    settings.bean_manage_parameters.bean_information = origins;
    harness.form.settings.set(settings);
    ({ page, element, render } = await harness.open(
      inputs ?? { bean: ingestBean(JSON.stringify(entry)) },
    ));
    await BeanPageHarness.unfold(element, render);
  }

  /** Where the form shows `part`: in its group or in "More fields". */
  const places = (part: string) =>
    [...element.querySelectorAll(`app-bean-origins ${part}`)].map((shown) =>
      shown.closest('#bean-form-more') ? 'more' : 'group',
    );

  for (const mix of [true, false]) {
    for (const origins of [true, false]) {
      it(`shows each of them once with the mix ${mix ? 'on' : 'off'} and the origins ${origins ? 'on' : 'off'}`, async () => {
        await open(mix, origins);

        expect(places('[id$="-mix"]')).toEqual([mix ? 'group' : 'more']);
        expect(places('.origin')).toEqual([origins ? 'group' : 'more']);
      });
    }
  }

  it('stores a blend chosen with the origins off, and keeps the origins', async () => {
    await open(true, false);
    const blend = [
      ...element.querySelectorAll<HTMLElement>(
        'app-bean-origins [role="radio"]',
      ),
    ].at(-1);
    blend.click();
    await render();
    await page.save();

    const stored = harness.db.entry<IBean>('BEANS', 'kiambu');
    expect(stored.beanMix).toBe('BLEND' as IBean['beanMix']);
    expect(stored.bean_information[0].country).toBe('Kenya');
  });

  for (const origins of [true, false]) {
    const place = origins ? 'their group' : '"More fields"';

    it(`keeps two origins without a mix as a blend when asked to in ${place}`, async () => {
      const template = {
        name: 'House blend',
        bean_information: [{ country: 'Brazil' }, { country: 'Kenya' }],
      } as IBean;
      await open(true, origins, { template });

      element
        .querySelector<HTMLElement>('app-bean-origins .offer button')
        .click();
      await render();

      expect(page.draft().beanMix).toBe('BLEND' as IBean['beanMix']);
      expect(element.querySelector('app-bean-origins .offer')).toBeNull();
    });

    it(`marks what an import recognised of an origin in ${place}`, async () => {
      const template = {
        name: 'Kiambu',
        bean_information: [{ country: 'Kenya', region: 'Kiambu' }],
      } as IBean;
      await open(true, origins, { template, recognised: true });

      const marks = element.querySelectorAll('.origin app-recognised-mark');
      expect(marks.length).toBe(2);
    });
  }
});

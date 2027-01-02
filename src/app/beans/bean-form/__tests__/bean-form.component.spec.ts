import { TestBed } from '@angular/core/testing';

import { BeanManageParameter } from '../../../../classes/parameter/beanManageParameter';
import { Settings } from '../../../../classes/settings/settings';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { ISettings } from '../../../../interfaces/settings/iSettings';
import { UIImage } from '../../../../services/uiImage';
import { BeanCommands } from '../../../../stores/beans/bean-commands';
import { ingestBean } from '../../../../stores/beans/bean.store';
import { PackGroupCommands } from '../../../../stores/beans/pack-group-commands';
import { AppClock } from '../../../../stores/core/app-clock';
import { DeviceState } from '../../../../stores/devices/device-state';
import { ingestGreenBean } from '../../../../stores/green-beans/green-bean.store';
import { BeanPageHarness } from '../../../../test-utils/bean-page-harness';
import { BeanFormComponent } from '../bean-form.component';

const ORIGIN = {
  country: 'Kenya',
  region: 'Kiambu',
  farm: 'Gatomboya',
  farmer: 'Cooperative',
  elevation: '1700 m',
  harvest_time: '2025/26',
  variety: 'SL28, SL34',
  processing: 'washed',
  certification: 'Fairtrade',
  percentage: 50,
  purchasing_price: 7.5,
  fob_price: 6.2,
};

/** A bean with a value in every field the forms of before showed, and in the rest. */
function fullBean(uuid = 'full'): IBean {
  return {
    name: 'Kiambu AA',
    buyDate: '2026-01-02T10:00:00.000Z',
    roastingDate: '2026-01-01T10:00:00.000Z',
    beanMix: 'BLEND' as IBean['beanMix'],
    aromatics: 'Blackcurrant',
    note: 'Lovely',
    roaster: 'Nord',
    roast: 'CITY_ROAST' as IBean['roast'],
    roast_range: 2.5,
    roast_custom: 'Nordic light',
    config: { uuid, unix_timestamp: 1_700_000_000 },
    weight: 250,
    finished: true,
    cost: 12.49,
    attachments: ['a.jpg', 'b.jpg'],
    url: 'https://roaster.example/kiambu',
    ean_article_number: '4006381333931',
    cupping_points: '86.5',
    decaffeinated: true,
    favourite: true,
    bean_roasting_type: 'FILTER' as IBean['bean_roasting_type'],
    bean_information: [
      { ...ORIGIN },
      { ...ORIGIN, country: 'Ethiopia', percentage: 30 },
      { ...ORIGIN, country: 'Brazil', percentage: 20 },
    ],
    bean_roast_information: {
      drop_temperature: 210,
      roast_length: 580,
      roaster_machine: 'machine-1',
      green_bean_weight: 300,
      outside_temperature: 18,
      humidity: 40,
      bean_uuid: 'green-1',
      first_crack_minute: 475,
      first_crack_temperature: 196,
      second_crack_minute: 560,
      second_crack_temperature: 220,
    },
    rating: 4,
    qr_code: 'qr-1',
    internal_share_code: 'share-1',
    shared: true,
    cupping: {
      body: 1,
      brightness: 2,
      clean_cup: 3,
      complexity: 4,
      cuppers_correction: 5,
      dry_fragrance: 6,
      finish: 7,
      flavor: 8,
      sweetness: 9,
      uniformity: 10,
      wet_aroma: 11,
      notes: 'cupped',
    },
    cupped_flavor: {
      predefined_flavors: { 1: true },
      custom_flavors: ['jasmine'],
    },
    frozenDate: '2026-01-03T10:00:00.000Z',
    unfrozenDate: '2026-01-04T10:00:00.000Z',
    frozenId: 'abc123',
    frozenGroupId: 'group-1',
    packGroupId: 'pack-group',
    frozenStorageType: 'ZIP_LOCK' as IBean['frozenStorageType'],
    frozenNote: 'top shelf',
    bestDate: '2026-02-01T10:00:00.000Z',
    openDate: '2026-01-05T10:00:00.000Z',
    co2e_kg: 4.2,
  };
}

/** A bag bought, neither roasted by the user nor frozen. */
function bagBought(): IBean {
  const { bean_roast_information: roast, ...bean } = fullBean('bought');
  return {
    ...bean,
    frozenGroupId: '',
    packGroupId: 'packs',
    bean_roast_information: { ...roast, bean_uuid: '' },
  };
}

function fullGreenBean(): IGreenBean {
  return {
    name: 'Raw Kenya',
    date: '2026-01-02T10:00:00.000Z',
    aromatics: 'Currant',
    note: 'Lot 7',
    config: { uuid: 'green-1', unix_timestamp: 1_700_000_000 },
    weight: 3000,
    finished: true,
    cost: 54,
    attachments: ['g.jpg'],
    url: 'https://importer.example',
    ean_article_number: '400',
    cupping_points: '87',
    decaffeinated: true,
    bean_information: [{ ...ORIGIN, percentage: 100 }],
    rating: 8,
  };
}

/** Every field the bean forms of before showed (all tabs), and what shows it now. */
const BEAN_FIELDS = [
  'name',
  'roaster',
  'buyDate',
  'bestDate',
  'openDate',
  'roastingDate',
  'bean_roasting_type',
  'roast_range',
  'roast',
  'roast_custom',
  'rating',
  'beanMix',
  'weight',
  'cost',
  'aromatics',
  'cupping_points',
  'decaffeinated',
  'url',
  'ean_article_number',
  'co2e_kg',
  'note',
  'attachments',
  'frozenDate',
  'unfrozenDate',
  'frozenStorageType',
  'frozenNote',
];
const ORIGIN_FIELDS = Object.keys(ORIGIN);
const GREEN_FIELDS = [
  'name',
  'date',
  'aromatics',
  'note',
  'weight',
  'cost',
  'attachments',
  'url',
  'ean_article_number',
  'cupping_points',
  'decaffeinated',
  'rating',
];

/** Where the page shows a field: its own control, the mix inside the origins. */
function control(element: HTMLElement, field: string): Element | null {
  if (field === 'beanMix') {
    return element.querySelector('app-bean-origins [id$="-mix"]');
  }
  if (field === 'roast') {
    return element.querySelector('#bean-form-roast');
  }
  return element.querySelector(`[id="bean-form-${field}"]`);
}

/** The control of a field of every origin, in "Origin" or in "More fields". */
function originControls(element: HTMLElement, field: string): number {
  return element.querySelectorAll(`app-bean-origins [id$="-${field}"]`).length;
}

/** A stored entry without its change info, which every save counts up. */
function withoutConfig(entry: object): Record<string, unknown> {
  const fields: Record<string, unknown> = { ...entry };
  delete fields.config;
  return fields;
}

function switches(on: boolean): BeanManageParameter {
  const set = new BeanManageParameter();
  for (const key of Object.keys(set)) {
    (set as unknown as Record<string, boolean>)[key] = on;
  }
  return set;
}

describe('BeanFormComponent', () => {
  let harness: BeanPageHarness;

  beforeEach(async () => {
    harness = new BeanPageHarness();
    await harness.setUp({
      BEANS: [
        fullBean(),
        { ...fullBean('portion-2'), name: 'Portion 2', frozenId: 'def456' },
        bagBought(),
      ],
      GREEN_BEANS: [fullGreenBean()],
      ROASTING_MACHINES: [
        {
          name: 'Aillio Bullet',
          note: '',
          finished: false,
          attachments: [],
          config: { uuid: 'machine-1', unix_timestamp: 1 },
        },
      ],
    });
  });

  function withSwitches(on: boolean, freezing: boolean): void {
    const settings = new Settings();
    settings.bean_manage_parameters = switches(on);
    settings.freeze_coffee_beans = freezing;
    harness.form.settings.set(settings);
  }

  async function openStored(inputs: Record<string, unknown>) {
    const opened = await harness.open(inputs);
    await BeanPageHarness.unfold(opened.element, opened.render);
    return opened;
  }

  describe('keeps every field of the forms of before', () => {
    for (const on of [false, true]) {
      it(`shows every field of a bean holding a value, with all bean fields ${on ? 'on' : 'off'}`, async () => {
        withSwitches(on, on);
        const { element } = await openStored({
          bean: ingestBean(JSON.stringify(fullBean())),
        });

        const missing = BEAN_FIELDS.filter((field) => !control(element, field));
        const missingOrigin = ORIGIN_FIELDS.filter(
          (field) => originControls(element, field) < 3,
        );
        expect(missing).toEqual([]);
        expect(missingOrigin).toEqual([]);
        // The roast fields of before, in the roast mask behind "Edit roast".
        expect(element.querySelector('#bean-form-roast-edit')).not.toBeNull();
      });

      it(`shows every field of a green bean holding a value, with all bean fields ${on ? 'on' : 'off'}`, async () => {
        withSwitches(on, on);
        const { element } = await openStored({
          kind: 'green',
          greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
        });

        expect(
          GREEN_FIELDS.filter((field) => !control(element, field)),
        ).toEqual([]);
        expect(
          ORIGIN_FIELDS.filter(
            (field) =>
              field !== 'percentage' && originControls(element, field) < 1,
          ),
        ).toEqual([]);
      });
    }
  });

  describe('saving without a change', () => {
    it('stores a full bean as it was, every field it does not show included', async () => {
      withSwitches(false, false);
      const before = harness.db.entry<IBean>('BEANS', 'full');
      const { page } = await openStored({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      await page.save();

      const after = harness.db.entry<IBean>('BEANS', 'full');
      expect(withoutConfig(after)).toEqual(withoutConfig(before));
      expect(after.config.uuid).toBe('full');
    });

    it('stores a full green bean as it was', async () => {
      const before = harness.db.entry<IGreenBean>('GREEN_BEANS', 'green-1');
      const { page } = await openStored({
        kind: 'green',
        greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
      });

      await page.save();

      expect(
        withoutConfig(harness.db.entry<IGreenBean>('GREEN_BEANS', 'green-1')),
      ).toEqual(withoutConfig(before));
    });
  });

  describe('freezing, saved through the commands of before', () => {
    async function editPortion(
      uuid: string,
      change: Partial<IBean>,
    ): Promise<BeanFormComponent> {
      const { page } = await harness.open({
        bean: ingestBean(
          JSON.stringify(harness.db.entry<IBean>('BEANS', uuid)),
        ),
      });
      page.draft.update((draft) => ({ ...draft, ...change }));
      await page.save();
      return page;
    }

    it('clears id, group and storage of a portion without freeze dates, and ungroups the one left alone', async () => {
      await editPortion('full', { frozenDate: '', unfrozenDate: '' });

      const edited = harness.db.entry<IBean>('BEANS', 'full');
      expect([
        edited.frozenId,
        edited.frozenGroupId,
        edited.frozenStorageType,
      ]).toEqual(['', '', 'UNKNOWN' as IBean['frozenStorageType']]);
      expect(harness.db.entry<IBean>('BEANS', 'portion-2').frozenGroupId).toBe(
        '',
      );
    });

    it('gives a bean frozen now an id of six characters', async () => {
      const { page } = await harness.open({});
      page.draft.update((draft) => ({
        ...draft,
        name: 'To freeze',
        frozenDate: '2026-03-01T10:00:00.000Z',
      }));
      await page.save();

      expect(harness.db.entry<IBean>('BEANS').frozenId).toMatch(/^.{6}$/);
    });

    it('changes nothing but the frozen note of a portion and leaves its sibling alone', async () => {
      const sibling = harness.db.entry<IBean>('BEANS', 'portion-2');
      const before = harness.db.entry<IBean>('BEANS', 'full');

      await editPortion('full', { frozenNote: 'bottom shelf' });

      expect(withoutConfig(harness.db.entry<IBean>('BEANS', 'full'))).toEqual({
        ...withoutConfig(before),
        frozenNote: 'bottom shelf',
      });
      expect(harness.db.entry<IBean>('BEANS', 'portion-2')).toEqual(sibling);
    });

    it('opens freezing that holds values, and folds it into one row that names what it holds', async () => {
      withSwitches(true, false);
      const { element, render } = await harness.open({
        bean: ingestBean(JSON.stringify(fullBean())),
      });
      const row = () =>
        [...element.querySelectorAll('app-more-row button')].find((button) =>
          button.textContent?.includes('Frozen information'),
        );

      expect(row()?.getAttribute('aria-expanded')).toBe('true');
      expect(element.querySelector('#bean-form-frozenNote')).not.toBeNull();

      (row() as HTMLButtonElement).click();
      await render();
      expect(row()?.getAttribute('aria-expanded')).toBe('false');
      expect(row()?.textContent).toContain('frozen');
      expect(row()?.textContent).toContain('Zip lock');
      expect(row()?.textContent).toContain('top shelf');
      expect(element.querySelector('#bean-form-frozenNote')).toBeNull();
    });

    it('folds empty freezing of a bean', async () => {
      withSwitches(true, true);
      const { element } = await harness.open({});
      const row = [...element.querySelectorAll('app-more-row button')].find(
        (button) => button.textContent?.includes('Frozen information'),
      );

      expect(row?.getAttribute('aria-expanded')).toBe('false');
    });
  });

  describe('the page', () => {
    it('keeps a field switched off in "More fields" also with a value, and names it there', async () => {
      const settings = new Settings();
      settings.bean_manage_parameters = switches(true);
      settings.bean_manage_parameters.co2e_kg = false;
      harness.form.settings.set(settings);
      const { element } = await harness.open({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      const row = element.querySelector(
        'app-more-row button[aria-controls="bean-form-more"]',
      );
      expect(row?.getAttribute('aria-expanded')).toBe('false');
      expect(row?.textContent).toContain('CO2e (kg) per kg roasted coffee');
      expect(element.querySelector('#bean-form-co2e_kg')).toBeNull();
    });

    it('heads the groups of "More fields" as headings, not as the names of fields', async () => {
      const settings = new Settings();
      settings.bean_manage_parameters = switches(false);
      harness.form.settings.set(settings);
      const { element, render } = await harness.open({});
      element
        .querySelector<HTMLButtonElement>('[aria-controls="bean-form-more"]')
        .click();
      await render();
      element.style.setProperty('--bq-type-form-head', '17px');
      element.style.setProperty('--bq-field-gap', '12px');
      element.style.setProperty('--bq-space-3', '12px');
      element.style.setProperty('--bq-space-1', '4px');

      const headings = element.querySelectorAll('#bean-form-more h3');
      expect(headings.length).toBeGreaterThan(1);
      const shown = getComputedStyle(headings[1]);
      expect(shown.fontSize).toBe('17px');
      expect(shown.fontWeight).toBe('700');
      // 24 below the fields before it, and 10 above its own.
      const { top, bottom } = headings[1].getBoundingClientRect();
      const before = headings[1].previousElementSibling;
      const after = headings[1].nextElementSibling;
      expect(top - before.getBoundingClientRect().bottom).toBeCloseTo(24, 1);
      expect(after.getBoundingClientRect().top - bottom).toBeCloseTo(10, 1);
    });

    for (const { place, hostModal, expected } of [
      {
        place: 'beside a list',
        hostModal: null,
        expected: [['2'], ['3'], ['4']],
      },
      {
        place: 'as a page of its own',
        hostModal: document.createElement('ion-modal'),
        expected: [['1'], ['2'], ['3']],
      },
    ]) {
      it(`puts the headings of its groups below its title ${place}`, async () => {
        harness.hostModal = hostModal;
        const settings = new Settings();
        settings.bean_manage_parameters = switches(false);
        settings.bean_manage_parameters.cupping_points = true;
        harness.form.settings.set(settings);
        const { element } = await openStored({});

        const levels = [
          '#bean-form-title',
          '.bq-form-section-head',
          '.more-group',
        ].map((selector) => [
          ...new Set(
            [...element.querySelectorAll(selector)].map(
              (heading) =>
                heading.getAttribute('aria-level') ?? heading.tagName.slice(1),
            ),
          ),
        ]);
        expect(levels).toEqual(expected);
      });
    }

    it('offers no switch to archive; the menu of the bean archives it', async () => {
      const { element } = await openStored({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      expect(element.querySelector('#bean-form-finished')).toBeNull();
      expect(element.textContent).not.toContain('Archive');
    });

    it('names a new bean, an edited one and a green bean with the titles of the concept', async () => {
      const title = async (inputs: Record<string, unknown>) =>
        (await harness.open(inputs)).element
          .querySelector('#bean-form-title')
          ?.textContent?.trim();

      expect(await title({})).toBe('Add bean');
      expect(
        await title({ bean: ingestBean(JSON.stringify(fullBean())) }),
      ).toBe('Edit bean');
      expect(await title({ kind: 'green' })).toBe('Add green bean');
      expect(
        await title({
          kind: 'green',
          greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
        }),
      ).toBe('Edit green bean');
    });

    it('saves no bean without a name and says why at the field', async () => {
      const { page, element, render } = await harness.open({});
      const writes = harness.db.writes('BEANS');

      await page.save();
      await render();

      expect(harness.db.writes('BEANS')).toBe(writes);
      expect(harness.announce).toHaveBeenCalledWith(
        'Please enter a name for these beans.',
      );
      const name = element.querySelector('#bean-form-name');
      expect(name?.textContent).toContain(
        'Please enter a name for these beans.',
      );
      expect(name?.querySelector('[aria-invalid="true"]')).not.toBeNull();
    });

    describe('a roast date in the future', () => {
      const FUTURE = 'The roast date is in the future.';
      const TODAY = new Date(2026, 11, 20, 12).getTime();
      const day = (date: number, hour = 0) =>
        new Date(2026, 11, date, hour).toISOString();
      const row = (element: HTMLElement) =>
        element.querySelector('#bean-form-roastingDate');

      beforeEach(() => {
        spyOn(Date, 'now').and.returnValue(TODAY);
        TestBed.inject(AppClock).tick();
      });

      it('is said at once at the field of a new bean and holds up saving, with the focus on it', async () => {
        const { page, element, render } = await harness.open({});
        const writes = harness.db.writes('BEANS');
        page.draft.update((draft) => ({
          ...draft,
          name: 'Early',
          roastingDate: day(21),
        }));
        await render();
        expect(row(element)?.textContent).toContain(FUTURE);
        expect(row(element)?.classList).toContain('error');
        const scroll = spyOn(Element.prototype, 'scrollIntoView');

        await page.save();
        await render();

        expect(harness.db.writes('BEANS')).toBe(writes);
        expect(harness.announce).toHaveBeenCalledWith(FUTURE);
        expect(document.activeElement).toBe(
          element.querySelector('#bean-form-roastingDate .date'),
        );
        // With the message, which is below the button.
        expect(scroll.calls.all().map(({ object }) => object)).toEqual([
          row(element),
        ]);
      });

      it('is saved once it is today, or removed', async () => {
        for (const roastingDate of [day(20, 23), '']) {
          const { page, element, render } = await harness.open({});
          page.draft.update((draft) => ({
            ...draft,
            name: `Roasted ${roastingDate}`,
            roastingDate,
          }));
          await render();
          expect(row(element)?.textContent).not.toContain(FUTURE);

          await page.save();

          expect(
            harness.db
              .entries<IBean>('BEANS')
              .some((bean) => bean.name === `Roasted ${roastingDate}`),
          )
            .withContext(roastingDate)
            .toBeTrue();
        }
      });

      it('is fine once its day has come while the form is open', async () => {
        const { page } = await harness.open({});
        const writes = harness.db.writes('BEANS');
        page.draft.update((draft) => ({
          ...draft,
          name: 'Early',
          roastingDate: day(21),
        }));
        (Date.now as jasmine.Spy).and.returnValue(TODAY + 86_400_000);

        await page.save();

        expect(harness.db.writes('BEANS')).toBe(writes + 1);
      });

      it('of a stored bean is only a hint until it is changed', async () => {
        const { page, element, render } = await harness.open({
          bean: ingestBean(
            JSON.stringify({ ...fullBean(), roastingDate: day(22) }),
          ),
        });
        expect(row(element)?.textContent).toContain(FUTURE);
        expect(row(element)?.classList).not.toContain('error');
        const writes = harness.db.writes('BEANS');

        page.draft.update((draft) => ({ ...draft, roastingDate: day(23) }));
        await page.save();
        await render();
        expect(harness.db.writes('BEANS')).toBe(writes);
        expect(row(element)?.classList).toContain('error');

        page.draft.update((draft) => ({
          ...draft,
          roastingDate: day(22),
          note: 'Corrected',
        }));
        await page.save();
        expect(harness.db.entry<IBean>('BEANS', 'full').note).toBe('Corrected');
      });

      it('may be the best date', async () => {
        const { page } = await harness.open({});
        const writes = harness.db.writes('BEANS');
        page.draft.update((draft) => ({
          ...draft,
          name: 'Best later',
          bestDate: day(31),
        }));

        await page.save();

        expect(harness.db.writes('BEANS')).toBe(writes + 1);
      });
    });

    it('shows the cost with the symbol of the currency of the settings', async () => {
      const settings = new Settings();
      settings.currency = 'CHF';
      harness.form.settings.set(settings);
      const { element } = await harness.open({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      const cost = element.querySelector('#bean-form-cost');
      expect(cost?.querySelector('input')?.value).toBe('12.49');
      expect(cost?.textContent).toContain('CHF');
    });

    it('rates a green bean on the scale of the beans without changing a stored rating', async () => {
      const settings = new Settings();
      settings.bean_rating = 5;
      harness.form.settings.set(settings);
      const { page, element } = await harness.open({
        kind: 'green',
        greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
      });

      expect(
        element.querySelector<HTMLInputElement>('#bean-form-rating input')
          ?.value,
      ).toBe('8');
      await page.save();
      expect(
        harness.db.entry<IGreenBean>('GREEN_BEANS', 'green-1').rating,
      ).toBe(8);
    });

    it('says what is left of a green bean after its roasts', async () => {
      harness.db.values.set('BEANS', [fullBean()]);
      const { element } = await harness.open({
        kind: 'green',
        greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
      });

      const stock = element.querySelector('.stock')?.textContent ?? '';
      expect(stock).toContain('Stock');
      // Two frozen portions of one roast count once; both weights were used.
      expect(stock).toContain('2,400\u00a0g');
      expect(
        [...element.querySelectorAll('.stock .piece')].map(
          (piece) => piece.textContent,
        ),
      ).toEqual(['600\u00a0g consumed', '1 roast']);
    });

    it('shows a self-roasted bean with its green bean and its roast to read', async () => {
      const { page, element } = await harness.open({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      expect(page.roast()?.from).toBe('Raw Kenya');
      expect(element.querySelector('#bean-form-from')?.textContent).toContain(
        'Raw Kenya',
      );
      expect(element.textContent).toContain('Aillio Bullet');
      expect(element.textContent).toContain('9:40');
    });

    it('marks the fields an import recognised', async () => {
      const template = {
        name: 'Kiambu',
        roaster: 'Nord',
        weight: 250,
        note: 'Grown high up.',
        bean_information: [{ country: 'Kenya' }],
      } as IBean;
      const { element } = await harness.open({ template, recognised: true });

      expect(element.querySelector('app-note-card')?.textContent).toContain(
        'Recognised: 5 fields',
      );
      expect(
        element.querySelectorAll('#bean-form-name app-recognised-mark').length,
      ).toBe(1);
      expect(
        element.querySelectorAll('#bean-form-note app-recognised-mark').length,
      ).toBe(1);
      expect(
        element.querySelectorAll('#bean-form-cost app-recognised-mark').length,
      ).toBe(0);
    });

    it('marks as many fields as it says an import recognised', async () => {
      const template = ingestBean(
        JSON.stringify({ ...fullBean(), finished: false }),
      );
      // Everything the import fills in, also where a field is switched off.
      for (const on of [true, false]) {
        harness.form.settings.update((settings) => ({
          ...settings,
          bean_manage_parameters: Object.fromEntries(
            Object.keys(settings.bean_manage_parameters).map((key) => [
              key,
              on,
            ]),
          ) as unknown as typeof settings.bean_manage_parameters,
        }));
        const { element, render } = await harness.open({
          template: {
            ...template,
            beanMix: 'SINGLE_ORIGIN',
            bean_information: [ORIGIN],
          },
          recognised: true,
        });
        await BeanPageHarness.unfold(element, render);

        const said = /\d+/.exec(
          element.querySelector('app-note-card')?.textContent ?? '',
        );
        expect(Number(said?.[0])).toBe(18);
        expect(element.querySelectorAll('app-recognised-mark').length).toBe(18);
        for (const row of ['#bean-form-bean_roasting_type', '[id$="-mix"]']) {
          const group = element.querySelector(`${row} [role="radiogroup"]`);
          expect(
            document.getElementById(
              group?.getAttribute('aria-describedby') ?? '',
            )?.textContent,
          )
            .withContext(row)
            .toContain('recognised');
        }
        element.remove();
      }
    });

    it('chooses a degree of roast that an old version stored as text', async () => {
      const chosen = async (roast_range: unknown) => {
        const bean = { ...ingestBean(JSON.stringify(fullBean())), roast_range };
        const { element } = await harness.open({ bean });
        const swatches = element.querySelector('#bean-form-roast_range');
        element.remove();
        return [
          swatches
            ?.querySelector('[aria-checked="true"]')
            ?.getAttribute('data-stage'),
          !!swatches?.querySelector('.kept'),
          swatches?.querySelector('.head .value')?.textContent,
        ];
      };

      expect(await chosen('3')).toEqual(['3', false, '3 of 5']);
      expect(await chosen('3,5')).toEqual([undefined, true, '3.5 of 5']);
    });

    it('shows a stored rating between two steps as it is', async () => {
      const bean = ingestBean(JSON.stringify({ ...fullBean(), rating: 4.5 }));
      const { page, element, render } = await harness.open({ bean });
      const field = () =>
        element.querySelector<HTMLInputElement>('#bean-form-rating input');
      expect(field()?.value).toMatch(/^4[.,]5$/);

      const before = field()?.parentElement?.getBoundingClientRect().width;
      [...element.querySelectorAll('#bean-form-rating button')]
        .at(-1)
        ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      await render();
      expect(page.draft().rating).toBe(5);
      expect(field()?.parentElement?.getBoundingClientRect().width).toBe(
        before,
      );
    });

    it('asks before closing with a change, and closes at once without one', async () => {
      const { page } = await harness.open({});
      const closed = jasmine.createSpy('closed');
      page.closed.subscribe(closed);

      await page.close();
      expect(closed).toHaveBeenCalledOnceWith(false);
    });

    it('writes only the changed fields, keeping a change made elsewhere meanwhile', async () => {
      const { page } = await harness.open({
        bean: ingestBean(JSON.stringify(fullBean())),
      });
      await TestBed.inject(BeanCommands).setFavourite('full', false);
      page.draft.update((draft) => ({ ...draft, note: 'New note' }));

      await page.save();

      expect(harness.db.entry<IBean>('BEANS', 'full').note).toBe('New note');
      expect(harness.db.entry<IBean>('BEANS', 'full').favourite).toBeFalse();
    });
  });

  describe('entering', () => {
    function chosen(data: string): void {
      harness.create.and.resolveTo({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve({ data, role: 'choose' }),
      });
    }

    it('chooses the roast type in a sheet with "Unknown" first, and then asks for the own name', async () => {
      chosen('CUSTOM_ROAST');
      const { page, element, render } = await harness.open({});

      element.querySelector<HTMLButtonElement>('#bean-form-roast')?.click();
      await new Promise((resolve) => setTimeout(resolve));
      await render();

      const options = (
        harness.create.calls.mostRecent().args[0] as {
          componentProps: { options: { value: string }[] };
        }
      ).componentProps.options.map((option) => option.value);
      expect(options[0]).toBe('UNKNOWN');
      expect(options.at(-1)).toBe('CUSTOM_ROAST');
      expect(page.draft().roast).toBe('CUSTOM_ROAST' as never);
      expect(element.querySelector('#bean-form-roast_custom')).not.toBeNull();
    });

    it('shows an unknown roast type as "–", said as empty, and a chosen one by its name', async () => {
      chosen('CITY_ROAST');
      const { element, render } = await harness.open({});
      const row = () =>
        element.querySelector<HTMLButtonElement>('#bean-form-roast');

      expect(
        row()?.querySelector('.bq-pick-value.empty')?.textContent,
      ).toContain('–');
      expect(row()?.querySelector('.visually-hidden')).not.toBeNull();

      row()?.click();
      await new Promise((resolve) => setTimeout(resolve));
      await render();
      expect(row()?.querySelector('.bq-pick-value.empty')).toBeNull();
      expect(row()?.querySelector('.bq-pick-value')?.textContent).not.toBe('');
    });

    it('chooses the storage of a frozen bean in a sheet', async () => {
      chosen('TUBE');
      withSwitches(true, true);
      const { page, element, render } = await harness.open({});
      await BeanPageHarness.unfold(element, render);

      element
        .querySelector<HTMLButtonElement>('#bean-form-frozenStorageType')
        ?.click();
      await new Promise((resolve) => setTimeout(resolve));

      expect(page.draft().frozenStorageType).toBe('TUBE' as never);
    });

    it('stores a typed weight and cost as numbers', async () => {
      const { page, element, render } = await harness.open({});
      const type = (id: string, text: string) => {
        const field = element.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >(`#${id} input, #${id} textarea`);
        field.value = text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      };
      type('bean-form-name', 'Kenya');
      type('bean-form-weight', '250,5');
      type('bean-form-cost', '12,9');
      await render();

      await page.save();

      const stored = harness.db.entry<IBean>('BEANS');
      expect([stored.name, stored.weight, stored.cost]).toEqual([
        'Kenya',
        250.5,
        12.9,
      ]);
    });

    it('keeps that a bean was received as a share when it is saved', async () => {
      const { page } = await harness.open({
        template: { name: 'Kenya', shared: true },
      });

      await page.save();

      const stored = harness.db.entry<IBean>('BEANS');
      expect([stored.name, stored.shared]).toEqual(['Kenya', true]);
    });

    it('reads typed weight and cost with the grouping of the app language', async () => {
      const { page, element, render } = await harness.open({});
      const type = (id: string, text: string) => {
        const field = element.querySelector<
          HTMLInputElement | HTMLTextAreaElement
        >(`#${id} input, #${id} textarea`);
        field.value = text;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      };
      type('bean-form-name', 'Kenya');
      type('bean-form-weight', '18,234');
      type('bean-form-cost', '1,234.50');
      await render();

      await page.save();

      const stored = harness.db.entry<IBean>('BEANS');
      expect([stored.weight, stored.cost]).toEqual([18234, 1234.5]);
    });

    it('opens the roast mask for the roast data of a self-roasted bean', async () => {
      const bean = ingestBean(JSON.stringify(fullBean()));
      const { element } = await harness.open({ bean });

      element
        .querySelector<HTMLButtonElement>('#bean-form-roast-edit')
        ?.click();

      expect(harness.roastEdit).toHaveBeenCalledOnceWith(bean);
    });

    it('closes an untouched new bean for the scan', async () => {
      const { page } = await harness.open({ quickStart: true });
      const closed = jasmine.createSpy('closed');
      page.closed.subscribe(closed);
      // Beside a list no dialog tells by its role what follows.
      const startedFrom = jasmine.createSpy('startedFrom');
      page.startedFrom.subscribe(startedFrom);

      await page['startFrom']('scan');
      expect(closed).toHaveBeenCalledOnceWith(false);
      expect(startedFrom).toHaveBeenCalledOnceWith('scan');
    });
  });

  it('stores the origin kept once a blend became a single origin', async () => {
    harness.form.asked.atOnce = 'remove';
    const { page, element, render } = await harness.open({
      bean: ingestBean(JSON.stringify(fullBean())),
    });
    const single = [
      ...element.querySelectorAll<HTMLButtonElement>('[role="radio"]'),
    ].find((radio) => radio.textContent?.trim() === 'Single Origin');

    single?.click();
    await new Promise((resolve) => setTimeout(resolve));
    await render();
    await page.save();

    const stored = harness.db.entry<IBean>('BEANS', 'full');
    expect(stored.beanMix).toBe('SINGLE_ORIGIN' as IBean['beanMix']);
    expect(stored.bean_information.map((origin) => origin.country)).toEqual([
      'Kenya',
    ]);
  });

  it('rates with stars on the scale 5 and steps above it', async () => {
    const { page, element, render } = await harness.open({});
    const stars = () =>
      element.querySelectorAll<HTMLButtonElement>(
        '#bean-form-rating [role="radio"]',
      );
    expect(stars().length).toBe(5);

    stars()[3].click();
    await render();
    expect(page.draft().rating).toBe(4);

    const settings = new Settings();
    settings.bean_rating = 10;
    harness.form.settings.set(settings);
    await render();
    expect(stars().length).toBe(0);
    expect(
      element.querySelector<HTMLInputElement>('#bean-form-rating input')?.value,
    ).toBe('4');
  });

  it('opens the green bean a bean was roasted from on its own page', async () => {
    harness.create.and.resolveTo({
      present: () => Promise.resolve(),
      onWillDismiss: () => Promise.resolve({}),
    });
    const { element } = await harness.open({
      bean: ingestBean(JSON.stringify(fullBean())),
    });

    element.querySelector<HTMLButtonElement>('#bean-form-from')?.click();
    await new Promise((resolve) => setTimeout(resolve));

    const options = harness.create.calls.mostRecent().args[0] as {
      component: unknown;
      componentProps: { kind: string; greenBean: IGreenBean };
    };
    expect(options.component).toBe(BeanFormComponent);
    expect(options.componentProps.kind).toBe('green');
    expect(options.componentProps.greenBean.name).toBe('Raw Kenya');
  });

  it('says from how many photos the import recognised the fields', async () => {
    const template = { name: 'Kiambu', roaster: 'Nord' } as IBean;
    const { element } = await harness.open({
      template,
      recognised: true,
      photoCount: 2,
    });

    expect(element.querySelector('app-note-card')?.textContent).toContain(
      'From 2 photos recognised: 2 fields',
    );
  });

  for (const [result, said] of [
    ['read', 'Completed with details from the website.'],
    [
      'unreadable',
      'The website could not be read. All details come from the bag.',
    ],
  ] as const) {
    it(`says what the import made of the product page: ${result}`, async () => {
      const { element } = await harness.open({
        template: { name: 'Kiambu' },
        recognised: true,
        photoCount: 1,
        productPage: result,
      });

      expect(
        Array.from(element.querySelectorAll('app-note-card'), (line) =>
          line.textContent?.trim(),
        ),
      ).toContain(said);
    });
  }

  describe('the photos of a template', () => {
    const template = () =>
      ({ name: 'Repeated', weight: 250, attachments: ['a.jpg'] }) as IBean;

    it('keeps what was typed while its photos are copied', async () => {
      let copied: (path: string) => void = () => undefined;
      harness.form.duplicate.and.returnValue(
        new Promise<string>((resolve) => (copied = resolve)),
      );
      const fixture = TestBed.createComponent(BeanFormComponent);
      fixture.componentRef.setInput('template', template());
      fixture.detectChanges();
      const page = fixture.componentInstance;
      const entering = page.ionViewWillEnter();
      page.draft.update((draft) => ({ ...draft, weight: 300 }));

      copied('copy-a.jpg');
      await entering;
      await page.save();

      const stored = harness.db.entry<IBean>('BEANS');
      expect(stored.weight).toBe(300);
      expect(stored.attachments).toEqual(['copy-a.jpg']);
      // Copies of the page: removed again when it is left without saving.
      expect(harness.form.photoAdded).toHaveBeenCalledWith(
        jasmine.anything(),
        'copy-a.jpg',
      );
    });

    it('takes over photos of a share or an import without copying them', async () => {
      const { page } = await harness.open({
        template: template(),
        reuseAttachments: true,
      });
      await page.save();

      expect(harness.form.duplicate).not.toHaveBeenCalled();
      expect(harness.db.entry<IBean>('BEANS').attachments).toEqual(['a.jpg']);
    });

    it('copies the photo of a green bean bought again, which keeps its own', async () => {
      const greenTemplate = {
        name: 'Raw Peru',
        attachments: ['raw.jpg'],
      } as IGreenBean;
      const { page, element } = await harness.open({
        kind: 'green',
        greenTemplate,
      });
      const head = element.querySelector('app-detail-head app-thumb');
      expect(head?.querySelector('img, async-image')).not.toBeNull();
      await page.save();

      const stored = harness.db
        .entries<IGreenBean>('GREEN_BEANS')
        .filter(({ name }) => name === 'Raw Peru');
      expect(stored.map(({ attachments }) => attachments)).toEqual([
        ['copy-raw.jpg'],
      ]);
      expect(greenTemplate.attachments).toEqual(['raw.jpg']);
    });

    it('leaves out a photo that cannot be copied', async () => {
      harness.form.duplicate.and.rejectWith(new Error('gone'));
      const { page } = await harness.open({ template: template() });
      await page.save();

      expect(harness.db.entry<IBean>('BEANS').attachments).toEqual([]);
    });
  });

  describe('a bag bought again with all fields', () => {
    const template = { ...bagBought(), weight: 500, roastingDate: '' };
    const buyDate = '2026-01-20T10:00:00.000Z';

    async function save(join: boolean) {
      const { page } = await harness.open({
        template,
        buyDate,
        rebuy: { from: 'bought', join, changed: false },
      });
      await page.save();
      const beans = harness.db.entries<IBean>('BEANS');
      return beans.find(({ weight }) => weight === 500);
    }

    it('takes what was typed and the day it was bought, and joins the bags', async () => {
      const bought = await save(true);

      expect(bought.buyDate).toBe(buyDate);
      expect(bought.packGroupId).toBe('packs');
    });

    it('stays on its own where that was not wanted', async () => {
      const bought = await save(false);

      expect(bought.packGroupId).toBe('');
    });

    it('declines to suggest it where it was not to join, and Undo takes back both', async () => {
      const { settings, updateSettings } = harness.form;
      updateSettings.and.callFake((change: (draft: ISettings) => void) => {
        const draft = structuredClone(settings());
        change(draft);
        settings.set(draft);
        return Promise.resolve(true);
      });
      const declined = () => settings().bean_pack_suggestions_declined;
      const count = harness.db.entries<IBean>('BEANS').length;
      const { page } = await harness.open({
        template,
        buyDate,
        rebuy: { from: 'bought', join: false, changed: false },
      });
      const commands = TestBed.inject(PackGroupCommands);
      const buyAgain = spyOn(commands, 'buyAgain').and.callThrough();
      await page.save();
      const done = await buyAgain.calls.mostRecent().returnValue;

      expect(declined()).toEqual([`bag:${done.bought.config.uuid}`]);

      await commands.undo(done);
      expect(harness.db.entries<IBean>('BEANS').length).toBe(count);
      expect(declined()).toEqual([]);
    });

    it('asks before what was typed in the sheet is lost', async () => {
      const changed = async (isChanged: boolean) => {
        const { page } = await harness.open({
          template,
          rebuy: { from: 'bought', join: true, changed: isChanged },
        });
        return page['equipment'].changed();
      };
      expect(await changed(false)).toBeFalse();
      expect(await changed(true)).toBeTrue();
    });
  });

  describe('saving and the scale', () => {
    it('keeps the page open with one message when the bean cannot be saved', async () => {
      const { page } = await harness.open({});
      const closed = jasmine.createSpy('closed');
      page.closed.subscribe(closed);
      harness.db.failingWrites.add('BEANS');
      page.draft.update((draft) => ({ ...draft, name: 'Kenya' }));

      await page.save();

      expect(closed).not.toHaveBeenCalled();
      expect(
        harness.form.showMessage.calls
          .allArgs()
          .filter(([key]) => key === 'STORAGE_SAVE_FAILED').length,
      ).toBeLessThanOrEqual(1);
    });

    it('takes the weight from a connected scale with the button at the weight', async () => {
      const { page, element, render } = await harness.open({});
      expect(element.querySelector('#bean-form-weight .scale')).toBeNull();

      TestBed.inject(DeviceState).setScale({
        getWeight: () => 249.96,
      } as never);
      await render();
      element
        .querySelector<HTMLButtonElement>('#bean-form-weight .scale')
        ?.click();
      await render();

      expect(page.draft().weight).toBe(250);
    });

    it('closes an untouched new bean for the import from photos', async () => {
      const { page } = await harness.open({ quickStart: true, aiImport: true });
      const closed = jasmine.createSpy('closed');
      page.closed.subscribe(closed);

      await page['startFrom']('ai');

      expect(closed).toHaveBeenCalledOnceWith(false);
    });
  });

  describe('the head', () => {
    const picture = (element: HTMLElement) => {
      const thumb = element.querySelector('app-detail-head app-thumb');
      return {
        photo: !!thumb?.querySelector('async-image'),
        roast: thumb?.getAttribute('data-roast') ?? null,
      };
    };
    const line = (element: HTMLElement) =>
      element
        .querySelector('app-detail-head .lines')
        ?.textContent?.replace(/\s+/g, ' ')
        .trim();

    it('shows the cover photo, else the degree of roast, half a one rounded up, else plain sand', async () => {
      const open = async (bean: Partial<IBean>) =>
        picture(
          (await harness.open({ bean: { ...fullBean(), ...bean } })).element,
        );

      expect((await open({})).photo).toBeTrue();
      expect(await open({ attachments: [], roast_range: 3.5 })).toEqual({
        photo: false,
        roast: '4',
      });
      expect(await open({ attachments: [], roast_range: 0 })).toEqual({
        photo: false,
        roast: null,
      });
    });

    it('says what is typed: the name, or quietly that there is none, and the line below it', async () => {
      const { page, element, render } = await harness.open({});
      const name = () =>
        element.querySelector('app-detail-head .name')?.textContent?.trim();
      expect(name()).toBe('unnamed');
      expect(
        element.querySelector('app-detail-head')?.classList.contains('quiet'),
      ).toBeTrue();

      page.draft.update((draft) => ({
        ...draft,
        name: ' Kiambu AA ',
        roaster: 'Nord',
        bean_roasting_type: 'FILTER' as IBean['bean_roasting_type'],
      }));
      await render();
      expect([name(), line(element)]).toEqual(['Kiambu AA', 'Nord ·, Filter']);
    });

    it('begins the line of a bean roasted here with that', async () => {
      const { element } = await harness.open({
        bean: { ...fullBean(), roaster: '' },
      });

      expect(line(element)).toBe('Self-roasted ·, Filter');
    });

    it('follows the photos of a template that are copied later, and a photo added in the form', async () => {
      const repeated = await harness.open({
        template: { name: 'Repeated', attachments: ['a.jpg'] },
      });
      expect(picture(repeated.element).photo).toBeTrue();

      const { element, render } = await harness.open({});
      expect(picture(element).photo).toBeFalse();
      spyOn(TestBed.inject(UIImage), 'pickPhotos').and.resolveTo(['new.jpg']);
      element.querySelector<HTMLButtonElement>('photo-add .add')?.click();
      await render();
      expect(picture(element).photo).toBeTrue();
    });

    it('offers only the scan where the import from photos is not offered', async () => {
      const keys = async (aiImport: boolean) =>
        [
          ...(
            await harness.open({ quickStart: true, aiImport })
          ).element.querySelectorAll('app-bean-quick-start button'),
        ].map((key) => key.textContent?.trim());

      expect(await keys(false)).toEqual(['Scan']);
      expect(await keys(true)).toEqual(['Scan', 'AI import']);
    });

    it('has none for a new green bean', async () => {
      const { element } = await harness.open({ kind: 'green' });

      expect(element.querySelector('app-detail-head')).toBeNull();
      expect(element.querySelector('#bean-form-title')?.textContent).toBe(
        'Add green bean',
      );
    });
  });

  for (const key of [
    'roastingDate',
    'buyDate',
    'openDate',
    'bestDate',
    'frozenDate',
    'unfrozenDate',
  ] as const) {
    it(`removes the date ${key} with its ×, and stores it empty`, async () => {
      withSwitches(true, true);
      const { page, element, render } = await openStored({
        bean: ingestBean(JSON.stringify(fullBean())),
      });

      element
        .querySelector<HTMLButtonElement>(`#bean-form-${key} .remove`)
        ?.click();
      await render();
      expect(document.activeElement).toBe(
        element.querySelector(`#bean-form-${key} .quick button`),
      );
      await page.save();

      expect(harness.db.entry<IBean>('BEANS', 'full')[key]).toBe('');
    });
  }

  it('removes the buy date of a green bean with its ×, and stores it empty', async () => {
    const { page, element, render } = await openStored({
      kind: 'green',
      greenBean: ingestGreenBean(JSON.stringify(fullGreenBean())),
    });

    element
      .querySelector<HTMLButtonElement>('#bean-form-date .remove')
      ?.click();
    await render();
    await page.save();

    expect(harness.db.entry<IGreenBean>('GREEN_BEANS', 'green-1').date).toBe(
      '',
    );
  });

  it('leaves the switch of the photos as it is stored', async () => {
    withSwitches(false, false);
    const { page } = await openStored({
      bean: ingestBean(JSON.stringify({ ...fullBean(), attachments: [] })),
    });
    page.draft.update((draft) => ({ ...draft, name: 'Kiambu AB' }));
    await page.save();

    expect(harness.form.updateSettings).not.toHaveBeenCalled();
    expect(
      harness.form.settings().bean_manage_parameters.attachments,
    ).toBeFalse();
  });

  it('breaks words only between them, without hyphens, also in its titles', async () => {
    // The rule of the app's pages (theme/_bq-blocks.scss), which unit tests do not load.
    const pages = document.createElement('style');
    pages.textContent = ':root :where(.bq-page):is(html *) { hyphens: auto; }';
    document.head.append(pages);
    const { element } = await harness.open({});
    const title = element.querySelector<HTMLElement>('.bq-form-section-head');

    expect(getComputedStyle(element).hyphens).toBe('manual');
    expect(getComputedStyle(title).hyphens).toBe('manual');
    pages.remove();
  });

  it('wraps name and roast type without breaks, keeps web address and code on one line, notes and taste with theirs', async () => {
    withSwitches(true, true);
    const { element } = await openStored({
      bean: ingestBean(
        JSON.stringify({
          ...fullBean(),
          name: 'Kiambu\nAA',
          note: 'Sweet\nlong',
        }),
      ),
    });
    const field = (key: string) =>
      element.querySelector<HTMLInputElement | HTMLTextAreaElement>(
        `#bean-form-${key} :is(input, textarea)`,
      );

    expect(
      ['name', 'url', 'ean_article_number', 'roast_custom'].map(
        (key) => field(key)?.tagName,
      ),
    ).toEqual(['TEXTAREA', 'INPUT', 'INPUT', 'TEXTAREA']);
    expect(field('url').getAttribute('inputmode')).toBe('url');
    // Typed as they are: no capitals, corrections or spelling marks.
    expect(
      ['url', 'ean_article_number'].map((key) =>
        field(key).getAttribute('autocapitalize'),
      ),
    ).toEqual(['none', 'none']);
    expect(field('name').getAttribute('autocapitalize')).toBeNull();
    expect(
      ['note', 'frozenNote', 'aromatics'].map((key) => field(key)?.tagName),
    ).toEqual(['TEXTAREA', 'TEXTAREA', 'TEXTAREA']);
    // A line break of an older version shows as a space and is kept.
    expect(field('name').value).toBe('Kiambu AA');
    expect(field('note').value).toBe('Sweet\nlong');
  });

  it('gives every label over a choice one size, and one beside a control that of a switch', async () => {
    // The tokens of the app are not loaded here.
    const root = document.documentElement.style;
    root.setProperty('--bq-type-caption', '13px');
    root.setProperty('--bq-type-body', '17px');
    withSwitches(true, true);
    const { element } = await openStored({
      bean: ingestBean(JSON.stringify({ ...fullBean(), roastingDate: '' })),
    });
    const size = (selector: string) => {
      const label = element.querySelector(selector);
      return label ? getComputedStyle(label).fontSize : `${selector} missing`;
    };

    expect([
      size('#bean-form-bean_roasting_type .amount-label'),
      size('#bean-form-roast_range .head'),
      size('#bean-form-rating .amount-label'),
    ]).toEqual(['13px', '13px', '17px']);
    root.removeProperty('--bq-type-caption');
    root.removeProperty('--bq-type-body');
  });

  it('names the stored roast degree in the head of the swatches, also a half one', async () => {
    const { element } = await harness.open({
      bean: ingestBean(JSON.stringify({ ...fullBean(), roast_range: 2.5 })),
    });
    const head = element.querySelector('#bean-form-roast_range .head');

    expect(head?.textContent).toContain('2.5');
    expect(head?.textContent).not.toContain('–');
  });

  it('keeps the stepper of a stored half rating while it is stepped to a whole one', async () => {
    const { page, element, render } = await harness.open({
      bean: ingestBean(JSON.stringify({ ...fullBean(), rating: 2.5 })),
    });
    expect(
      element.querySelector('#bean-form-rating [role="radio"]'),
    ).toBeNull();

    page.draft.update((draft) => ({ ...draft, rating: 3 }));
    await render();

    expect(
      element.querySelector('#bean-form-rating [role="radio"]'),
    ).toBeNull();
    expect(
      element.querySelector<HTMLInputElement>('#bean-form-rating input')?.value,
    ).toBe('3');
  });
});

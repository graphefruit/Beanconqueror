import { TestBed } from '@angular/core/testing';

import moment from 'moment';

import { IBean } from '../../../interfaces/bean/iBean';
import { IBeanRoastInformation } from '../../../interfaces/bean/iBeanRoastInformation';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { ingestBean, toLegacyBean } from '../../../stores/beans/bean.store';
import {
  ingestGreenBean,
  toLegacyGreenBean,
} from '../../../stores/green-beans/green-bean.store';
import { BeanFormHarness } from '../../../test-utils/bean-form-harness';
import {
  legacyBeanEntry,
  legacyGreenBeanEntry,
  legacyRoastedBeanEntry,
  oldBlendEntry,
} from '../../../test-utils/legacy-bean-entries';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { BeanFormComponent } from '../bean-form/bean-form.component';

const NOW = Date.parse('2026-03-01T18:30:00.000Z');

/** What the add form stores for a bean of which only the name was entered. */
const NEW_BEAN: Omit<IBean, 'config'> = {
  name: 'Kenya',
  buyDate: '',
  roastingDate: '',
  note: '',
  roaster: '',
  roast: 'UNKNOWN' as IBean['roast'],
  roast_range: 0,
  roast_custom: '',
  beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
  aromatics: '',
  weight: 0,
  finished: false,
  cost: 0,
  attachments: [],
  decaffeinated: false,
  cupping_points: '',
  bean_roasting_type: 'UNKNOWN' as IBean['bean_roasting_type'],
  bean_information: [{} as IBean['bean_information'][number]],
  url: '',
  ean_article_number: '',
  bean_roast_information: {
    drop_temperature: 0,
    roast_length: 0,
    roaster_machine: '',
    green_bean_weight: 0,
    outside_temperature: 0,
    humidity: 0,
    bean_uuid: '',
    first_crack_minute: 0,
    first_crack_temperature: 0,
    second_crack_minute: 0,
    second_crack_temperature: 0,
  },
  rating: 0,
  qr_code: '',
  internal_share_code: '',
  favourite: false,
  shared: false,
  cupping: {
    body: 0,
    brightness: 0,
    clean_cup: 0,
    complexity: 0,
    cuppers_correction: 0,
    dry_fragrance: 0,
    finish: 0,
    flavor: 0,
    sweetness: 0,
    uniformity: 0,
    wet_aroma: 0,
    notes: '',
  },
  cupped_flavor: { predefined_flavors: {}, custom_flavors: [] },
  frozenDate: '',
  unfrozenDate: '',
  frozenId: '',
  frozenGroupId: '',
  frozenStorageType: 'UNKNOWN' as IBean['frozenStorageType'],
  frozenNote: '',
  bestDate: '',
  openDate: '',
  co2e_kg: 0,
};

/**
 * What the bean add and edit forms store today, through the real commands
 * and storage, also for data of older versions. The tabs are left out: what
 * they change is set on the form's bean, as they do.
 */
describe('What the bean forms store', () => {
  let db: MemoryDatabase;

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    const harness = new BeanFormHarness();
    harness.withoutTemplate(BeanFormComponent);
    TestBed.configureTestingModule({
      providers: [...db.providers(), ...harness.providers()],
    });
    db.values.set('BEANS', [
      legacyBeanEntry(),
      oldBlendEntry(),
      legacyRoastedBeanEntry('green-bean-0'),
    ]);
    db.values.set('GREEN_BEANS', [legacyGreenBeanEntry()]);
    await TestBed.inject(UIBeanStorage).initializeStorage();
    await TestBed.inject(UIGreenBeanStorage).initializeStorage();
  });

  /** The stored bean with this uuid, or the one added last, without config. */
  function stored(uuid?: string): Record<string, unknown> {
    const fields: Record<string, unknown> = {
      ...db.entry<IBean>('BEANS', uuid),
    };
    delete fields.config;
    return fields;
  }

  /** A stored bean as the bean store hands it to the cards and forms. */
  function fromStore(entry: object) {
    return ingestBean(JSON.stringify(entry));
  }

  /** The inputs of the forms of before, by the names of the bean page. */
  const INPUTS: Record<string, string> = {
    bean_template: 'template',
    greenBean: 'roastedFrom',
  };

  /**
   * Opens the bean page with `inputs`, enters `entered` and `roast` as its
   * fields and the roast fields do, and saves.
   */
  async function add(
    inputs: Record<string, unknown>,
    entered: Partial<IBean> = {},
    roast: Partial<IBeanRoastInformation> = {},
  ): Promise<BeanFormComponent> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(INPUTS[name] ?? name, value);
    }
    const form = fixture.componentInstance;
    await form.ionViewWillEnter();
    form.draft.update((draft) => ({ ...draft, ...entered }));
    Object.assign(form.roastEdit().bean_roast_information, roast);
    await form.save();
    return form;
  }

  /** Opens the bean page for the stored `entry`, enters `entered` and saves. */
  async function edit(
    entry: object,
    entered: Partial<IBean> = {},
  ): Promise<BeanFormComponent> {
    const fixture = TestBed.createComponent(BeanFormComponent);
    fixture.componentRef.setInput('bean', fromStore(entry));
    const form = fixture.componentInstance;
    await form.ionViewWillEnter();
    form.draft.update((draft) => ({ ...draft, ...entered }));
    await form.save();
    return form;
  }

  describe('adding', () => {
    it('stores a bean of only a name with the defaults and one empty origin', async () => {
      await add({}, { name: 'Kenya' });

      expect(stored()).toEqual(NEW_BEAN);
    });

    it('repeats a bean of older data with weight and cost as numbers and the texts as text', async () => {
      await add({ bean_template: toLegacyBean(fromStore(legacyBeanEntry())) });

      expect(stored()).toEqual({
        ...NEW_BEAN,
        name: 'Kenia AA',
        roastingDate: '2020-09-01T00:00:00.000Z',
        roaster: '42',
        roast_range: 2.5,
        beanMix: 'UNKNOWN',
        weight: 250,
        cost: 12.5,
        attachments: ['copy-/bean_a.jpg'],
        cupping_points: '86',
        // Both origins stay, the share stored as text too.
        bean_information: [
          {
            country: 'Ethiopia',
            region: 'Guji',
            variety: 'Heirloom',
            percentage: 60,
          },
          {
            country: 'Kenya',
            variety: 'SL28',
            percentage: '40',
          },
        ],
        cupped_flavor: { predefined_flavors: {}, custom_flavors: ['jasmine'] },
      });
    });

    it('roasts a green bean of older data into a new bean linked to it', async () => {
      const greenBean = ingestGreenBean(JSON.stringify(legacyGreenBeanEntry()));
      await add(
        { greenBean: toLegacyGreenBean(greenBean) },
        { weight: 250 },
        { green_bean_weight: 300, roast_length: 610 },
      );

      const bean = stored();
      expect(moment(bean.roastingDate as string).valueOf()).toBe(NOW);
      const withoutDate: Record<string, unknown> = {
        ...bean,
        roastingDate: '',
      };
      expect(withoutDate).toEqual({
        ...NEW_BEAN,
        name: 'Raw Kenya',
        weight: 250,
        // Taken over from the green bean as it reads them.
        cupping_points: '86',
        ean_article_number: '4006381333931',
        bean_information: [{ country: 'Kenya', percentage: '100' }],
        bean_roast_information: {
          ...NEW_BEAN.bean_roast_information,
          bean_uuid: 'green-bean-0',
          green_bean_weight: 300,
          roast_length: 610,
        },
      });
      expect(db.writes('GREEN_BEANS')).toBe(0);
    });

    it('takes over the texts, flavours and mix of the green bean, not its weight, cost or rating', async () => {
      const greenBean = {
        ...legacyGreenBeanEntry(),
        aromatics: 'Blackcurrant',
        note: 'Lot 7',
        url: 'https://importer.example/kenya',
        decaffeinated: true,
        weight: 1000,
        cost: 30,
        rating: 4,
        date: '2026-01-01',
        attachments: ['green.jpg'],
      };
      await add({
        greenBean: toLegacyGreenBean(
          ingestGreenBean(JSON.stringify(greenBean)),
        ),
      });

      expect(stored()).toEqual(
        jasmine.objectContaining({
          aromatics: 'Blackcurrant',
          note: 'Lot 7',
          url: 'https://importer.example/kenya',
          decaffeinated: true,
          beanMix: 'SINGLE_ORIGIN' as IBean['beanMix'],
          weight: 0,
          cost: 0,
          rating: 0,
          buyDate: '',
          attachments: [],
          roaster: '',
        }),
      );
    });
  });

  describe('editing', () => {
    it('stores a bean of older data with the texts as text, the missing fields filled in and a frozen id', async () => {
      spyOn(Math, 'random').and.returnValue(0.123456789);

      await edit(legacyBeanEntry(), { name: 'Kenia AA, new bag' });

      expect(stored('bean-1')).toEqual({
        ...NEW_BEAN,
        name: 'Kenia AA, new bag',
        roastingDate: '2020-09-01T00:00:00.000Z',
        roaster: '42',
        roast_range: 2.5,
        beanMix: 'UNKNOWN',
        weight: 250,
        cost: 12.5,
        attachments: ['/bean_a.jpg'],
        cupping_points: '86',
        bean_information: [
          {
            country: 'Ethiopia',
            region: 'Guji',
            variety: 'Heirloom',
            percentage: 60,
          },
          {
            country: 'Kenya',
            variety: 'SL28',
            percentage: '40',
          },
        ],
        cupped_flavor: { predefined_flavors: {}, custom_flavors: ['jasmine'] },
        frozenDate: '2020-09-05T00:00:00.000Z',
        // A frozen bean without an id gets one.
        frozenId: '297d1e',
      });
    });

    it('keeps all origins of an old blend and only the share that was given', async () => {
      await edit(oldBlendEntry());

      expect(stored('old-blend')).toEqual(
        jasmine.objectContaining({
          beanMix: 'BLEND' as IBean['beanMix'],
          cost: 0,
          roast_range: 2.5,
          bean_information: [
            { country: 'Brazil', percentage: 100 },
            { country: 'Peru' },
            { country: 'Colombia' },
          ],
        }),
      );
    });

    it('fills in the roast information a bean of an older version lacks and shows no roast tab', async () => {
      const entry = legacyBeanEntry();
      delete entry.bean_roast_information;
      const form = await edit(entry);

      expect(!!form.roast()).toBeFalse();

      expect(stored('bean-1').bean_roast_information).toEqual(
        NEW_BEAN.bean_roast_information,
      );
    });

    it('keeps the roast information of a roasted bean of older data as stored, filling in what is missing', async () => {
      const form = await edit(legacyRoastedBeanEntry('green-bean-0'));

      expect(!!form.roast()).toBeTrue();

      expect(stored('roasted').bean_roast_information).toEqual({
        ...NEW_BEAN.bean_roast_information,
        bean_uuid: 'green-bean-0',
        green_bean_weight: '300',
        first_crack_temperature: '196',
        humidity: null,
        roaster_machine: null,
      });
      expect(stored('roasted').weight).toBe(250);
    });
  });
});

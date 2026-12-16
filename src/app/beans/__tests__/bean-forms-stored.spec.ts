import { provideZonelessChangeDetection, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import moment from 'moment';

import { Settings } from '../../../classes/settings/settings';
import { StorageClass } from '../../../classes/storageClass';
import { IBean } from '../../../interfaces/bean/iBean';
import { RequiredFields } from '../../../services/a11y/required-fields.service';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBeanHelper } from '../../../services/uiBeanHelper';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIFileHelper } from '../../../services/uiFileHelper';
import { UIGreenBeanStorage } from '../../../services/uiGreenBeanStorage';
import { UIHelper } from '../../../services/uiHelper';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import { ingestBean, toLegacyBean } from '../../../stores/beans/bean.store';
import {
  ingestGreenBean,
  toLegacyGreenBean,
} from '../../../stores/green-beans/green-bean.store';
import { SettingsCommands } from '../../../stores/settings/settings-commands';
import { SettingsStore } from '../../../stores/settings/settings.store';
import {
  legacyBeanEntry,
  legacyGreenBeanEntry,
  legacyRoastedBeanEntry,
  oldBlendEntry,
} from '../../../test-utils/legacy-bean-entries';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { BeansAddComponent } from '../beans-add/beans-add.component';
import { BeansEditComponent } from '../beans-edit/beans-edit.component';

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
    for (const form of [BeansAddComponent, BeansEditComponent]) {
      TestBed.overrideComponent(form as Type<unknown>, {
        set: { template: '', imports: [] },
      });
    }
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        provideZonelessChangeDetection(),
        {
          provide: SettingsStore,
          useValue: { settings: signal(new Settings()) },
        },
        { provide: SettingsCommands, useValue: {} },
        { provide: RequiredFields, useValue: {} },
        {
          provide: UIAlert,
          useValue: { showMessage: () => Promise.resolve() },
        },
        {
          provide: UIAnalytics,
          useValue: {
            trackEvent: () => undefined,
            trackBulkEvents: () => undefined,
            trackBulkContentImpressions: () => undefined,
          },
        },
        {
          provide: UIBeanHelper,
          useValue: { logUsedBeanParameters: () => undefined },
        },
        {
          provide: UIHelper,
          useValue: { cloneData: (v: unknown) => StorageClass.cloneData(v) },
        },
        {
          provide: UIImage,
          useValue: {
            deleteAddedPhotos: () => Promise.resolve(),
            deleteRemovedPhotos: () => Promise.resolve(),
          },
        },
        {
          provide: UIFileHelper,
          useValue: {
            duplicateInternalFile: (path: string) =>
              Promise.resolve(`copy-${path}`),
          },
        },
        { provide: Platform, useValue: {} },
        { provide: AlertController, useValue: {} },
        { provide: UIToast, useValue: { showInfoToast: () => undefined } },
        {
          provide: ModalController,
          useValue: { dismiss: () => Promise.resolve(true) },
        },
      ],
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
    const beans = db.values.get('BEANS') as IBean[];
    const bean = uuid
      ? beans.find((entry) => entry.config.uuid === uuid)
      : beans.at(-1);
    const fields: Record<string, unknown> = { ...bean };
    delete fields.config;
    return fields;
  }

  /** A stored bean as the bean store hands it to the cards and forms. */
  function fromStore(entry: object) {
    return ingestBean(JSON.stringify(entry));
  }

  async function add(inputs: Record<string, unknown> = {}) {
    const fixture = TestBed.createComponent(BeansAddComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    await fixture.componentInstance.ionViewWillEnter();
    return fixture.componentInstance;
  }

  function edit(entry: object) {
    const fixture = TestBed.createComponent(BeansEditComponent);
    fixture.componentRef.setInput('bean', fromStore(entry));
    return fixture.componentInstance;
  }

  describe('adding', () => {
    it('stores a bean of only a name with the defaults and one empty origin', async () => {
      const form = await add();
      form.data.name = 'Kenya';

      await form.addBean();

      expect(stored()).toEqual(NEW_BEAN);
    });

    it('repeats a bean of older data with weight and cost as numbers and the texts as text', async () => {
      const form = await add({
        bean_template: toLegacyBean(fromStore(legacyBeanEntry())),
      });

      await form.addBean();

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
      const form = await add({ greenBean: toLegacyGreenBean(greenBean) });
      // What the roast tab writes.
      form.data.bean_roast_information.green_bean_weight = 300;
      form.data.bean_roast_information.roast_length = 610;
      form.data.weight = 250;

      await form.addBean();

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
      const form = await add({
        greenBean: toLegacyGreenBean(
          ingestGreenBean(JSON.stringify(greenBean)),
        ),
      });

      await form.addBean();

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
      const form = edit(legacyBeanEntry());
      form.data().name = 'Kenia AA, new bag';

      await form.editBean();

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
        frozenId: jasmine.stringMatching(/^\w{6}$/),
      });
    });

    it('keeps all origins of an old blend and only the share that was given', async () => {
      const form = edit(oldBlendEntry());

      await form.editBean();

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
      const form = edit(entry);

      expect(form.showRoast()).toBeFalse();
      await form.editBean();

      expect(stored('bean-1').bean_roast_information).toEqual(
        NEW_BEAN.bean_roast_information,
      );
    });

    it('keeps the roast information of a roasted bean of older data as stored, filling in what is missing', async () => {
      const form = edit(legacyRoastedBeanEntry('green-bean-0'));

      expect(form.showRoast()).toBeTrue();
      await form.editBean();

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

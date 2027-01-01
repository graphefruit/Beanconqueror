import { provideZonelessChangeDetection, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AlertController, ModalController, Platform } from '@ionic/angular';

import { provideTranslateService, TranslateService } from '@ngx-translate/core';
import { EMPTY } from 'rxjs';

import { Settings } from '../../../../classes/settings/settings';
import { QuestionSheetComponent } from '../../../../components/ui/question-sheet/question-sheet.component';
import { IBean } from '../../../../interfaces/bean/iBean';
import { IGreenBean } from '../../../../interfaces/green-bean/iGreenBean';
import { VALUE_PICKER_PORT } from '../../../../services/ports/value-picker-port';
import { ScaleSwitch } from '../../../../services/scale-switch.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIAlert } from '../../../../services/uiAlert';
import { UIAnalytics } from '../../../../services/uiAnalytics';
import { UIBeanStorage } from '../../../../services/uiBeanStorage';
import { UIGreenBeanStorage } from '../../../../services/uiGreenBeanStorage';
import { UIRoastingMachineStorage } from '../../../../services/uiRoastingMachineStorage';
import { UIToast } from '../../../../services/uiToast';
import { BeanStore } from '../../../../stores/beans/bean.store';
import { DeleteCommands } from '../../../../stores/delete-commands';
import { DeviceState } from '../../../../stores/devices/device-state';
import { SettingsStore } from '../../../../stores/settings/settings.store';
import { MemoryDatabase } from '../../../../test-utils/memory-database';
import { MachinePickSheetComponent } from '../machine-pick-sheet.component';
import { RoastFormComponent } from '../roast-form.component';

const NOW = Date.parse('2026-12-16T09:00:00.000Z');

/** A roasted bean with every field filled, none of them a default. */
function fullBean(uuid: string, fields: Partial<IBean> = {}): IBean {
  return {
    config: { uuid, unix_timestamp: 1_700_000_000 },
    name: 'Kenya Kiambu',
    buyDate: '2026-12-01T00:00:00.000Z',
    roastingDate: '2026-12-10T08:00:00.000Z',
    note: 'bright',
    roaster: '',
    roast: 'CITY_ROAST',
    roast_range: 2.5,
    roast_custom: 'nordic',
    beanMix: 'SINGLE_ORIGIN',
    aromatics: 'Blackcurrant',
    weight: 101.5,
    finished: false,
    cost: 2.16,
    attachments: ['a.jpg'],
    cupping_points: '86',
    decaffeinated: true,
    url: 'https://example.com',
    ean_article_number: '123',
    bean_roasting_type: 'FILTER',
    bean_information: [
      {
        country: 'Kenya',
        region: 'Kiambu',
        farm: 'F',
        farmer: 'G',
        elevation: '1700',
        harvest_time: '2025',
        variety: 'SL28',
        processing: 'washed',
        certification: 'Bio',
        percentage: 100,
        purchasing_price: 3,
        fob_price: 4,
      },
    ],
    bean_roast_information: {
      drop_temperature: 212.5,
      roast_length: 580,
      roaster_machine: 'nano',
      green_bean_weight: 120,
      outside_temperature: 21,
      humidity: 48,
      bean_uuid: 'kenya',
      first_crack_minute: 475,
      first_crack_temperature: 196,
      second_crack_minute: 560,
      second_crack_temperature: 205,
    },
    rating: 4,
    qr_code: 'qr',
    internal_share_code: 'share',
    favourite: true,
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
    cupped_flavor: { predefined_flavors: { 1: true }, custom_flavors: ['x'] },
    frozenDate: '',
    unfrozenDate: '',
    frozenId: '',
    frozenGroupId: '',
    packGroupId: 'pack-group',
    frozenStorageType: 'UNKNOWN',
    frozenNote: '',
    bestDate: '2027-01-01T00:00:00.000Z',
    openDate: '2026-12-12T00:00:00.000Z',
    co2e_kg: 1.5,
    ...fields,
  } as unknown as IBean;
}

const GREEN = {
  config: { uuid: 'kenya', unix_timestamp: 1_600_000_000 },
  name: 'Kenya Kiambu',
  note: 'from the importer',
  date: '',
  aromatics: 'Blackcurrant',
  weight: 3000,
  finished: false,
  cost: 54,
  attachments: [],
  cupping_points: '86',
  decaffeinated: false,
  url: 'https://example.com',
  ean_article_number: '123',
  rating: 0,
  bean_information: [{ country: 'Kenya', percentage: 100 }],
} as unknown as IGreenBean;

describe('RoastFormComponent', () => {
  let db: MemoryDatabase;
  let fixture: ComponentFixture<RoastFormComponent>;
  let showUndoToast: jasmine.Spy;
  let showInfoToast: jasmine.Spy;
  let showNoteToast: jasmine.Spy;
  let announceUndone: jasmine.Spy;
  let closed: jasmine.Spy;
  let weight: number;
  let brews: number;
  let sheet: { data?: unknown; role?: string };
  let created: jasmine.Spy;

  beforeEach(() => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    showUndoToast = jasmine.createSpy('showUndoToast').and.resolveTo(false);
    showInfoToast = jasmine.createSpy('showInfoToast');
    showNoteToast = jasmine.createSpy('showNoteToast');
    announceUndone = jasmine.createSpy('announceUndone');
    weight = 0;
    brews = 0;
    sheet = {};
    created = jasmine.createSpy('create').and.callFake(() =>
      Promise.resolve({
        present: () => Promise.resolve(),
        onWillDismiss: () => Promise.resolve(sheet),
        querySelector: () => null,
      }),
    );
    const settings = new Settings();
    settings.date_format = 'DD.MM.YYYY';
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        provideTranslateService(),
        provideZonelessChangeDetection(),
        { provide: SettingsStore, useValue: { settings: signal(settings) } },
        { provide: ModalController, useValue: { create: created } },
        {
          provide: Platform,
          useValue: {
            is: () => false,
            pause: EMPTY,
            resume: EMPTY,
            backButton: {
              subscribeWithPriority: () => ({ unsubscribe: () => undefined }),
            },
          },
        },
        { provide: TabletLayoutService, useValue: { tablet: () => false } },
        { provide: ScaleSwitch, useValue: { forBeans: () => undefined } },
        {
          provide: DeviceState,
          useValue: {
            scale: () => ({ getWeight: () => weight }),
            scaleConnected: () => true,
          },
        },
        {
          provide: VALUE_PICKER_PORT,
          useValue: {
            pickDate: () =>
              Promise.resolve({
                ok: true,
                value: {
                  kind: 'chosen',
                  date: new Date('2026-12-15T10:00:00.000Z'),
                },
              }),
          },
        },
        {
          provide: DeleteCommands,
          useValue: {
            brewCount: () => brews,
            beanBrewCounts: () => ({ deleted: 0, kept: brews }),
          },
        },
        {
          provide: UIToast,
          useValue: {
            showUndoToast,
            showInfoToast,
            showNoteToast,
            announceUndone,
          },
        },
        {
          provide: AlertController,
          useValue: { getTop: () => Promise.resolve(undefined) },
        },
        {
          provide: UIAlert,
          useValue: {
            showMessage: () => Promise.resolve(),
          },
        },
        { provide: UIAnalytics, useValue: { trackEvent: () => undefined } },
      ],
    });
  });

  afterEach(() =>
    (fixture?.nativeElement as HTMLElement | undefined)?.remove(),
  );

  async function open(
    inputs: { greenBeanUuid?: string; beanUuid?: string },
    beans: IBean[],
    greenBeans: IGreenBean[] = [GREEN],
  ): Promise<RoastFormComponent> {
    db.values.set('BEANS', beans);
    db.values.set('GREEN_BEANS', greenBeans);
    db.values.set('ROASTING_MACHINES', [
      {
        config: { uuid: 'nano', unix_timestamp: 1 },
        name: 'Kaffelogic Nano 7',
        note: '',
        finished: false,
        attachments: [],
      },
    ]);
    await TestBed.inject(UIBeanStorage).initializeStorage();
    await TestBed.inject(UIGreenBeanStorage).initializeStorage();
    await TestBed.inject(UIRoastingMachineStorage).initializeStorage();
    fixture = TestBed.createComponent(RoastFormComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    closed = jasmine.createSpy('closed');
    fixture.componentInstance.closed.subscribe(closed);
    document.body.append(fixture.nativeElement as HTMLElement);
    await render();
    return fixture.componentInstance;
  }

  async function render(): Promise<void> {
    for (let i = 0; i < 3; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  }

  const element = () => fixture.nativeElement as HTMLElement;
  const text = () => element().textContent ?? '';

  /** The field of a cell by the key of its label; translations are keys here. */
  function field(label: string): HTMLInputElement | HTMLTextAreaElement | null {
    const labelElement = [...element().querySelectorAll('label')].find(
      (candidate) =>
        candidate.textContent?.trim().replace(/\s*\*$/, '') === label,
    );
    return labelElement
      ? element().querySelector<HTMLInputElement>(`#${labelElement.htmlFor}`)
      : null;
  }

  async function type(label: string, value: string): Promise<void> {
    const input = field(label);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await render();
  }

  async function leave(label: string): Promise<void> {
    field(label).dispatchEvent(new Event('blur'));
    await render();
  }

  /** The pieces of the first line of the head. */
  function headPieces(): (string | null)[] {
    return [...element().querySelectorAll('.head-text .piece')].map(
      (piece) => piece.textContent,
    );
  }

  function noteOf(label: string): string {
    const input = field(label);
    const id = input.getAttribute('aria-describedby');
    return id ? (document.getElementById(id)?.textContent?.trim() ?? '') : '';
  }

  async function save(): Promise<void> {
    element().querySelector<HTMLElement>('app-head-save button').click();
    await render();
    await new Promise((resolve) => setTimeout(resolve));
    await render();
  }

  function stored(uuid: string): IBean {
    return db.entries<IBean>('BEANS').find((bean) => bean.config.uuid === uuid);
  }

  /** A stored bean without its config, which the storage counts up on a save. */
  function withoutConfig(bean: IBean): Omit<IBean, 'config'> {
    const fields: Partial<IBean> = { ...bean };
    delete fields.config;
    return fields as Omit<IBean, 'config'>;
  }

  const ROAST_FIELDS = [
    'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
    'ROASTING_SECTION.BEAN.ROAST_LENGTH',
    'ROASTING_SECTION.BEAN.DROP_TEMPERATURE',
    'ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE',
    'ROASTING_SECTION.BEAN.FIRST_CRACK_TEMPERATURE',
    'ROASTING_SECTION.BEAN.SECOND_CRACK_MINUTE',
    'ROASTING_SECTION.BEAN.SECOND_CRACK_TEMPERATURE',
    'ROASTING_SECTION.BEAN.OUTSIDE_TEMPERATURE',
    'ROASTING_SECTION.BEAN.HUMIDITY',
    'BEAN_DATA_WEIGHT_AFTER_ROASTING',
  ];

  describe('recording', () => {
    const last = fullBean('last');

    it('takes the last roast of this green bean before a later one of another', async () => {
      const other = fullBean('other', {
        config: { uuid: 'other', unix_timestamp: 1_800_000_000 },
        bean_roast_information: {
          ...last.bean_roast_information,
          bean_uuid: 'peru',
          roaster_machine: '',
          roast_length: 300,
        },
      });
      await open({ greenBeanUuid: 'kenya' }, [last, other]);

      expect(
        element().querySelector('#roast-form-machine')?.textContent,
      ).toContain('Kaffelogic Nano 7');
      expect(
        element().querySelector('button.add-row app-pieces .piece')
          ?.textContent,
      ).toBe('9:40');
    });

    it('starts with the machine of the last roast of all for a green bean never roasted, passing over roasts without one', async () => {
      const later = fullBean('later', {
        config: { uuid: 'later', unix_timestamp: 1_800_000_000 },
        roastingDate: '2026-12-15T10:00:00.000Z',
        bean_roast_information: {
          ...last.bean_roast_information,
          bean_uuid: 'peru',
          roaster_machine: '',
        },
      });
      await open(
        { greenBeanUuid: 'peru' },
        [last, later],
        [
          GREEN,
          { ...GREEN, name: 'Peru', config: { ...GREEN.config, uuid: 'peru' } },
        ],
      );

      expect(
        element().querySelector('#roast-form-machine')?.textContent,
      ).toContain('Kaffelogic Nano 7');
    });

    it('starts from the green bean, today and the machine of the last roast, with empty measures', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);

      expect(text()).toContain('ROAST_FORM_RECORD');
      expect(headPieces()).toEqual([
        'Kenya Kiambu',
        'ROAST_HEAD_GREEN',
        'ROAST_HEAD_FREE',
      ]);
      expect(
        element().querySelector('#roast-form-machine')?.textContent,
      ).toContain('Kaffelogic Nano 7');
      expect(
        element().querySelector('#roast-form-date')?.textContent?.trim(),
      ).toBe('16.12.2026');
      expect(field('ROASTING_SECTION.BEAN.ROAST_LENGTH').value).toBe('');
      expect(field('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT').value).toBe('');
      expect(element().querySelector('app-segment')).not.toBeNull();
      expect(element().querySelector('app-roast-swatches')).not.toBeNull();
      expect(field('NOTES')).not.toBeNull();
      expect(text()).toContain('ROAST_BECOMES');
    });

    it('sets the colon of a time while typing and shows m:ss once the field is left', async () => {
      await open({ greenBeanUuid: 'kenya' }, []);
      const length = 'ROASTING_SECTION.BEAN.ROAST_LENGTH';

      await type(length, '1030');
      expect(field(length).value).toBe('10:30');
      await type(length, '10305');
      expect(field(length).value).toBe('10:30');

      await type('ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE', '8');
      await leave('ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE');
      expect(field('ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE').value).toBe(
        '8:00',
      );
      expect(text()).toContain('2:30\u00a0· 24');

      await type(length, '7:75');
      await leave(length);
      expect(field(length).value).toBe('7:75');
      expect(noteOf(length)).toBe('ROAST_CHECK_SECONDS');
      await type(length, '7:30');
      expect(noteOf(length)).toBe('ROAST_CHECK_ORDER');
    });

    it('says a warning once as it comes, not again while typing on', async () => {
      await open({ greenBeanUuid: 'kenya' }, []);
      const status = () =>
        element().querySelector('p[role="status"]')?.textContent?.trim();
      expect(status()).toBe('');

      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '3100');
      const said = status();
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '3200');

      expect(said).toBe('ROAST_CHECK_SAID');
      expect(status()).toBe(said);
      expect(noteOf('ROASTING_SECTION.BEAN.ROAST_LENGTH')).toBe(
        'ROAST_CHECK_LONG',
      );
    });

    it('warns of more green bean than in stock and of a roasted weight over the green one, live', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);

      // Each warning a row of its own below the card's value, which it describes.
      const warning = (id: string) => element().querySelector(`#${id}`);
      const describes = (label: string, id: string) =>
        field(label).getAttribute('aria-describedby')?.split(' ').includes(id);
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '3000');
      expect(warning('roast-form-stock-warning')?.textContent).toBe(
        'ROAST_STOCK_OVER',
      );
      expect(
        describes(
          'ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT',
          'roast-form-stock-warning',
        ),
      ).toBeTrue();
      expect(
        field('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT').getAttribute(
          'aria-invalid',
        ),
      ).toBe('true');
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');
      expect(warning('roast-form-stock-warning')).toBeNull();
      await type('BEAN_DATA_WEIGHT_AFTER_ROASTING', '130');
      expect(warning('roast-form-over-green')?.textContent).toBe(
        'ROAST_OVER_GREEN',
      );
      expect(
        describes('BEAN_DATA_WEIGHT_AFTER_ROASTING', 'roast-form-over-green'),
      ).toBeTrue();
      await type('BEAN_DATA_WEIGHT_AFTER_ROASTING', '101');
      expect(text()).toContain('15.8');
    });

    it('has nothing left of a green bean roasted beyond its weight, and warns only once a weight is typed', async () => {
      TestBed.inject(TranslateService).setTranslation('en', {
        ROAST_HEAD_FREE: '{{grams}} free',
        ROAST_HEAD_LEFT: '{{grams}} left',
        ROAST_STOCK_OVER: 'more than {{grams}}',
      });
      TestBed.inject(TranslateService).use('en');
      // 120 g were roasted of the 100 g bought.
      await open(
        { greenBeanUuid: 'kenya' },
        [last],
        [{ ...GREEN, weight: 100 }],
      );
      const warning = () =>
        element().querySelector('#roast-form-stock-warning')?.textContent;

      expect(headPieces()).toContain('0\u00a0g free');
      expect(warning()).toBeUndefined();

      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '50');
      expect(warning()).toBe('more than 0\u00a0g');
      await save();
      expect(showUndoToast).toHaveBeenCalledWith(
        'ROAST_RECORDED\u00a0· 0\u00a0g left',
      );
    });

    it('takes the weights from the scale and says so', async () => {
      await open({ greenBeanUuid: 'kenya' }, []);
      weight = 120.04;
      element().querySelector<HTMLElement>('app-cell button.scale').click();
      await render();

      expect(field('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT').value).toBe(
        '120',
      );
      expect(noteOf('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT')).toBe(
        'ROAST_FROM_SCALE',
      );
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '121');
      expect(noteOf('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT')).toBe('');
    });

    it('takes over only the empty times and temperatures of the last roast', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '10:00');
      const button = [
        ...element().querySelectorAll<HTMLElement>('button.add-row'),
      ][0];
      // Pieces without a dot at a line end.
      expect(
        [...button.querySelectorAll('app-pieces .piece')].map(
          (piece) => piece.textContent,
        ),
      ).toEqual([
        '9:40',
        '212.5\u00a0°C',
        'ROAST_LAST_FIRST_CRACK',
        '196\u00a0°C',
      ]);

      button.click();
      await render();

      expect(field('ROASTING_SECTION.BEAN.ROAST_LENGTH').value).toBe('10:00');
      expect(field('ROASTING_SECTION.BEAN.FIRST_CRACK_MINUTE').value).toBe(
        '7:55',
      );
      expect(field('BEAN_DATA_WEIGHT_AFTER_ROASTING').value).toBe('');
      expect(showInfoToast).toHaveBeenCalledWith(
        'ROAST_LAST_TAKEN_OTHER\u00a0· ROAST_LAST_KEPT_ONE',
        false,
      );
    });

    it('shows no tick where nothing of the last roast was taken over', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      const button = element().querySelector<HTMLElement>('button.add-row');
      button.click();
      await render();
      expect(showInfoToast).toHaveBeenCalledTimes(1);

      button.click();
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '10:00');
      button.click();

      expect(showInfoToast).toHaveBeenCalledTimes(1);
      expect(showNoteToast.calls.allArgs()).toEqual([
        ['ROAST_LAST_ALREADY', false],
        ['ROAST_LAST_KEPT_ONE', false],
      ]);
    });

    it('stores the roasted bean once, with the note of this roast, and can take it back', async () => {
      TestBed.inject(TranslateService).setTranslation('en', {
        ROAST_HEAD_LEFT: 'left {{grams}}',
      });
      TestBed.inject(TranslateService).use('en');
      await open({ greenBeanUuid: 'kenya' }, [last]);
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');
      await type('BEAN_DATA_WEIGHT_AFTER_ROASTING', '101');
      await type('NOTES', 'this roast');
      showUndoToast.and.resolveTo(true);
      const writes = db.writes('BEANS');

      await save();

      expect(db.writes('BEANS')).toBe(writes + 2);
      expect(closed).toHaveBeenCalledOnceWith(true);
      expect(showUndoToast).toHaveBeenCalledWith(
        // 3,000 g less the 120 g of the last roast and the 120 g of this one.
        'ROAST_RECORDED\u00a0· left 2,760\u00a0g',
      );
      // Taken back: only the bean of before is left.
      expect(db.uuids('BEANS')).toEqual(['last']);
      expect(announceUndone).toHaveBeenCalled();
    });

    it('saves from the head, once on a double tap', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');
      const button = element().querySelector<HTMLElement>(
        'ion-header app-head-save button',
      );
      const writes = db.writes('BEANS');

      button.click();
      button.click();
      await render();
      await new Promise((resolve) => setTimeout(resolve));
      await render();

      expect(db.writes('BEANS')).toBe(writes + 1);
      expect(element().querySelector('ion-footer')).toBeNull();
    });

    it('hints at seconds over 59 without holding the roast up', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      const length = 'ROASTING_SECTION.BEAN.ROAST_LENGTH';
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');
      await type(length, '7:75');
      const writes = db.writes('BEANS');
      expect(noteOf(length)).toBe('ROAST_CHECK_SECONDS');
      expect(field(length).getAttribute('aria-invalid')).toBeNull();

      await save();

      expect(db.writes('BEANS')).toBe(writes + 1);
    });

    it('stores what the copy list shows', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');
      await type('NOTES', 'this roast');

      await save();

      const added = db.entry<IBean>('BEANS');
      expect(added.config.uuid).not.toBe('last');
      expect(added.note).toBe('this roast');
      // The cost stays empty, as before.
      expect(added.cost).toBe(0);
      expect(added.roaster).toBe('');
      expect(added.bean_roast_information).toEqual(
        jasmine.objectContaining({
          bean_uuid: 'kenya',
          green_bean_weight: 120,
          roaster_machine: 'nano',
        }),
      );
    });
    it('keeps the roasted bean when a brew uses it by the time of the undo', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      showUndoToast.and.resolveTo(true);
      brews = 1;

      await save();

      expect(db.uuids('BEANS').length).toBe(2);
      expect(showNoteToast).toHaveBeenCalledWith('ROAST_UNDO_IN_USE');
    });

    it('chooses the machine, the date and the roast type in sheets and shows the copy list', async () => {
      await open({ greenBeanUuid: 'kenya' }, [last]);
      const click = async (selector: string) => {
        element().querySelector<HTMLElement>(selector).click();
        await render();
        await new Promise((resolve) => setTimeout(resolve));
        await render();
      };

      sheet = { data: '', role: 'choose' };
      await click('#roast-form-machine');
      expect(created).toHaveBeenCalledWith(
        jasmine.objectContaining({
          component: MachinePickSheetComponent,
          componentProps: { chosen: 'nano', greenBeanUuid: 'kenya' },
        }),
      );
      expect(
        element().querySelector('#roast-form-machine')?.textContent,
      ).toContain('–');

      await click('#roast-form-date');
      expect(
        element().querySelector('#roast-form-date')?.textContent?.trim(),
      ).toBe('15.12.2026');

      TestBed.inject(TranslateService).setTranslation(
        'en',
        { BEAN_DATA_ROAST_NAME_TYPE: 'Roast style' },
        true,
      );
      TestBed.inject(TranslateService).use('en');
      sheet = { data: 'CUSTOM_ROAST', role: 'choose' };
      await click('#roast-form-type');
      // The sheet gets its title translated, as it shows it as it is.
      expect(
        (
          created.calls.mostRecent().args[0] as {
            componentProps: { title: string };
          }
        ).componentProps.title,
      ).toBe('Roast style');
      expect(
        element().querySelector('#roast-form-type')?.textContent,
      ).toContain('ROAST_TYPE_CUSTOM_ROAST');
      expect(field('BEAN_DATA_CUSTOM_ROAST_NAME')).not.toBeNull();

      sheet = {};
      await click('#roast-form-copy');
      const props = (
        created.calls.mostRecent().args[0] as {
          componentProps: { rows: { label: string }[] };
        }
      ).componentProps;
      expect(props.rows[0].label).toBe('BEAN_DATA_NAME');
      expect(
        [
          ...element().querySelectorAll('#roast-form-copy app-pieces .piece'),
        ].map((piece) => piece.textContent),
      ).toEqual(['Kenya Kiambu', 'ROAST_BECOMES_COUNT_OTHER']);
    });

    it('asks before it closes with changes', async () => {
      const component = await open({ greenBeanUuid: 'kenya' }, [last]);
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '120');

      await component.close();
      expect(created.calls.mostRecent().args[0].component).toBe(
        QuestionSheetComponent,
      );
      expect(closed).not.toHaveBeenCalled();

      sheet = { data: 'discard', role: 'answered' };
      await component.close();
      expect(closed).toHaveBeenCalledOnceWith(false);
    });
  });

  it('breaks words only between them, without hyphens', async () => {
    // The rule of the app's pages (theme/_bq-blocks.scss), which unit tests do not load.
    const pages = document.createElement('style');
    pages.textContent = ':root :where(.bq-page):is(html *) { hyphens: auto; }';
    document.head.append(pages);
    await open({ greenBeanUuid: 'kenya' }, []);

    expect(
      getComputedStyle(
        element().querySelector<HTMLElement>('.bq-form-group-title'),
      ).hyphens,
    ).toBe('manual');
    pages.remove();
  });

  describe('editing', () => {
    it('shows only the roast data, all ten fields of it, and names the green bean left', async () => {
      await open({ beanUuid: 'roasted' }, [fullBean('roasted')]);

      expect(text()).toContain('ROAST_FORM_EDIT');
      // The green bean left on a line of its own.
      expect(headPieces()).toEqual(['Kenya Kiambu', 'ROAST_HEAD_ROASTED']);
      expect(element().querySelector('.head-text > span')?.textContent).toBe(
        'ROAST_HEAD_LEFT',
      );
      expect(
        element().querySelector('#roast-form-machine')?.textContent,
      ).toContain('Kaffelogic Nano 7');
      element().querySelector<HTMLElement>('app-more-row button').click();
      await render();
      for (const label of ROAST_FIELDS) {
        expect(field(label)).withContext(label).not.toBeNull();
      }
      expect(field('ROASTING_SECTION.BEAN.ROAST_LENGTH').value).toBe('9:40');
      expect(field('ROASTING_SECTION.BEAN.HUMIDITY').value).toBe('48');
      expect(noteOf('BEAN_DATA_WEIGHT_AFTER_ROASTING')).toBe(
        'ROAST_WEIGHT_IS_BEAN',
      );
      for (const absent of [
        '#roast-form-date',
        'app-segment',
        'app-roast-swatches',
        '#roast-form-type',
        '#roast-form-copy',
        'button.add-row',
      ]) {
        expect(element().querySelector(absent)).withContext(absent).toBeNull();
      }
      expect(field('NOTES')).toBeNull();
    });

    it('stores a roasted bean saved without changes as it was', async () => {
      const bean = fullBean('roasted');
      await open({ beanUuid: 'roasted' }, [bean]);
      const before = structuredClone(stored('roasted'));
      const writes = db.writes('BEANS');

      await save();

      // Not written at all: its change info stays as well.
      expect(db.writes('BEANS')).toBe(writes);
      expect(stored('roasted')).toEqual(before);
      expect(withoutConfig(stored('roasted'))).toEqual(withoutConfig(bean));
      expect(closed).toHaveBeenCalledOnceWith(true);
      expect(showUndoToast).not.toHaveBeenCalled();
    });

    it('keeps what another place changed while the mask was open', async () => {
      await open({ beanUuid: 'roasted' }, [fullBean('roasted')]);
      await TestBed.inject(BeanStore).update('roasted', (bean) => {
        bean.bean_roast_information.humidity = 60;
        bean.weight = 99;
      });
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '1000');

      await save();

      expect(stored('roasted').bean_roast_information.humidity).toBe(60);
      expect(stored('roasted').weight).toBe(99);
      expect(stored('roasted').bean_roast_information.roast_length).toBe(600);
    });

    it('stores only the changed roast data, once, keeps fields it does not know, and can take it back', async () => {
      const bean = fullBean('roasted');
      // From a newer version or another device.
      Object.assign(bean.bean_roast_information, { roast_profile: 'p.alog' });
      await open({ beanUuid: 'roasted' }, [bean]);
      let undo: (undo: boolean) => void = () => undefined;
      showUndoToast.and.returnValue(
        new Promise<boolean>((resolve) => (undo = resolve)),
      );
      const writes = db.writes('BEANS');
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '1000');
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '130');

      await save();

      expect(db.writes('BEANS')).toBe(writes + 1);
      expect(showUndoToast).toHaveBeenCalledWith(
        'ROAST_SAVED\u00a0· ROAST_HEAD_LEFT',
      );
      expect(withoutConfig(stored('roasted'))).toEqual(
        withoutConfig({
          ...bean,
          bean_roast_information: {
            ...bean.bean_roast_information,
            roast_length: 600,
            green_bean_weight: 130,
          },
        }),
      );

      undo(true);
      await render();
      await new Promise((resolve) => setTimeout(resolve));

      expect(db.writes('BEANS')).toBe(writes + 2);
      expect(withoutConfig(stored('roasted'))).toEqual(withoutConfig(bean));
      expect(announceUndone).toHaveBeenCalled();
    });

    it('opens a bean whose roast information is stored as null with empty fields', async () => {
      const bean = fullBean('bought', {
        bean_roast_information: null,
      });
      await open({ beanUuid: 'bought' }, [bean]);

      expect(field('ROASTING_SECTION.BEAN.ROAST_LENGTH').value).toBe('');
      expect(text()).toContain('ROAST_FORM_EDIT');
    });
  });

  describe('a frozen portion', () => {
    const portion = (
      uuid: string,
      green: number,
      fields: Partial<IBean> = {},
    ) => {
      const bean = fullBean(uuid, {
        frozenGroupId: 'bag',
        frozenId: uuid,
        frozenDate: '2026-12-11T00:00:00.000Z',
        ...fields,
      });
      bean.bean_roast_information.green_bean_weight = green;
      return bean;
    };
    const portions = () => [
      portion('p1', 40),
      portion('p2', 40, { weight: 33.7 }),
      portion('p3', 40, { note: 'third' }),
      fullBean('other', { name: 'Other' }),
    ];

    it('names its place and its own share of the green bean', async () => {
      await open({ beanUuid: 'p2' }, portions());

      expect(text()).toContain('ROAST_HEAD_PART');
      expect(text()).toContain('ROAST_FOR_ALL_PARTS_OTHER');
      // A row of its own below the green bean weight.
      expect(
        [...element().querySelectorAll('p.note app-pieces .piece')].map(
          (piece) => piece.textContent,
        ),
      ).toEqual(['ROAST_PORTION_OF', 'ROAST_PORTION_ONLY']);
    });

    it('tells the bag left open that the times go to all portions, but names no place', async () => {
      const openBag = fullBean('rest', { frozenGroupId: 'bag' });
      openBag.bean_roast_information.green_bean_weight = 20;
      await open({ beanUuid: 'rest' }, [openBag, ...portions()]);

      expect(text()).not.toContain('ROAST_HEAD_PART');
      expect(text()).toContain('ROAST_FOR_ALL_PARTS_OTHER');
      expect(
        [...element().querySelectorAll('p.note app-pieces .piece')].map(
          (piece) => piece.textContent,
        ),
      ).toEqual(['ROAST_PORTION_OF']);
    });

    it('changes nothing of the other portions when saved without changes', async () => {
      const beans = portions();
      beans[0].bean_roast_information.roast_length = 600;
      await open({ beanUuid: 'p2' }, beans);
      const writes = db.writes('BEANS');

      await save();

      expect(db.writes('BEANS')).toBe(writes);
      for (const bean of beans) {
        expect(withoutConfig(stored(bean.config.uuid)))
          .withContext(bean.config.uuid)
          .toEqual(withoutConfig(bean));
      }
    });

    it('gives the changed times and machine to all portions, the weights only to this one', async () => {
      const beans = portions();
      await open({ beanUuid: 'p2' }, beans);
      await type('ROASTING_SECTION.BEAN.ROAST_LENGTH', '1000');
      await type('ROASTING_SECTION.BEAN.GREEN_BEAN_WEIGHT', '45');
      await type('BEAN_DATA_WEIGHT_AFTER_ROASTING', '38');

      await save();

      const [p1, p2, p3, other] = beans;
      expect(withoutConfig(stored('p1'))).toEqual(
        withoutConfig({
          ...p1,
          bean_roast_information: {
            ...p1.bean_roast_information,
            roast_length: 600,
          },
        }),
      );
      expect(withoutConfig(stored('p3'))).toEqual(
        withoutConfig({
          ...p3,
          bean_roast_information: {
            ...p3.bean_roast_information,
            roast_length: 600,
          },
        }),
      );
      expect(withoutConfig(stored('p2'))).toEqual(
        withoutConfig({
          ...p2,
          weight: 38,
          bean_roast_information: {
            ...p2.bean_roast_information,
            roast_length: 600,
            green_bean_weight: 45,
          },
        }),
      );
      expect(withoutConfig(stored('other'))).toEqual(withoutConfig(other));
      expect(showUndoToast).toHaveBeenCalledWith(
        'ROAST_SAVED_PARTS_OTHER\u00a0· ROAST_HEAD_LEFT',
      );
    });
  });

  it('reads the store it is given', () => {
    expect(TestBed.inject(BeanStore)).toBeDefined();
  });
});

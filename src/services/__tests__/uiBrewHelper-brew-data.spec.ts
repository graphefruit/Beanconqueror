import { TestBed } from '@angular/core/testing';

import { ModalController } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';
import { Subject } from 'rxjs';

import { BeanArchiveFlow } from '../../app/beans/bean-archive/bean-archive-flow';
import { BrewAddComponent } from '../../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../../app/brew/brew-edit/brew-edit.component';
import { BrewRatingComponent } from '../../app/brew/brew-rating/brew-rating.component';
import type { Suppliers } from '../../brew-session/rules/measure-sources';
import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { Mill } from '../../classes/mill/mill';
import { ManageBrewParameter } from '../../classes/parameter/manageBrewParameter';
import { RepeatBrewParameter } from '../../classes/parameter/repeatBrewParameter';
import { Preparation } from '../../classes/preparation/preparation';
import { PreparationTool } from '../../classes/preparation/preparationTool';
import { PreparationDeviceType } from '../../classes/preparationDevice';
import { Settings } from '../../classes/settings/settings';
import { StorageClass } from '../../classes/storageClass';
import { BREW_QUANTITY_TYPES_ENUM } from '../../enums/brews/brewQuantityTypes';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import { BeanStore } from '../../stores/beans/bean.store';
import { EMPTY_VALUES } from '../../stores/brews/brew-draft';
import { valuesOfBrew } from '../../stores/brews/brew-draft-rules';
import { prefillIndex } from '../../stores/brews/brew-prefill-index';
import { BrewPrefillStore } from '../../stores/brews/brew-prefill.store';
import { MEASURED_BREW_FIELDS } from '../../stores/brews/brew-visibility-rules';
import { MillStore } from '../../stores/mills/mill.store';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { WaterStore } from '../../stores/waters/water.store';
import { NO_SUPPLIERS } from '../../test-utils/no-suppliers';
import { CoffeeBluetoothDevicesService } from '../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { UIAlert } from '../uiAlert';
import { UIAnalytics } from '../uiAnalytics';
import { UIBeanHelper } from '../uiBeanHelper';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewHelper } from '../uiBrewHelper';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIHelper } from '../uiHelper';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';
import { UISettingsStorage } from '../uiSettingsStorage';
import { UIToast } from '../uiToast';
import { UIWaterStorage } from '../uiWaterStorage';

interface IEntry {
  config: { uuid: string };
}

/** A collection in memory; like the real one it returns nothing for an unknown uuid. */
class FakeStorage<T extends IEntry> {
  public entries: T[] = [];
  private readonly events = new Subject<void>();

  public attachOnEvent() {
    return this.events.asObservable();
  }

  public getAllEntries(): T[] {
    return this.entries;
  }

  public getRawEntries(): T[] {
    return this.entries;
  }

  public getByUUID(uuid: string): T | undefined {
    return this.entries.find((entry) => entry.config.uuid === uuid);
  }

  /** A change the storage announces. */
  public change(entries: T[]): void {
    this.entries = entries;
    this.events.next();
  }
}

interface IModalOptions {
  component: unknown;
  componentProps?: Record<string, unknown>;
  htmlAttributes?: Record<string, string>;
}

/** Every modal closes right after it was presented. */
class ClosingModalController {
  public readonly opened: IModalOptions[] = [];
  public dismissData: unknown;
  /** What happens while the modal is open, e.g. the user saving in it. */
  public whileOpen: () => void = () => undefined;

  public create(options: IModalOptions) {
    this.opened.push(options);
    return Promise.resolve({
      present: () => Promise.resolve(),
      onWillDismiss: () => {
        this.whileOpen();
        return Promise.resolve({ data: this.dismissData });
      },
    });
  }
}

function allParameters(active: boolean): ManageBrewParameter {
  const parameters = new ManageBrewParameter();
  for (const key of Object.keys(parameters)) {
    parameters[key] = active;
  }
  return parameters;
}

function onlyParameter(name: string): ManageBrewParameter {
  const parameters = allParameters(false);
  parameters[name] = true;
  return parameters;
}

function withUuid<T extends IEntry>(entry: T, uuid: string): T {
  entry.config.uuid = uuid;
  return entry;
}

function tool(uuid: string, archived: boolean): PreparationTool {
  const entry = withUuid(new PreparationTool(), uuid);
  entry.archived = archived;
  return entry;
}

/** A brew with a value in every field a user can fill. */
function recordedBrew(): Brew {
  const brew = new Brew();
  Object.assign(brew, {
    bean: 'bean-1',
    mill: 'mill-1',
    method_of_preparation: 'preparation-1',
    grind_size: '12',
    grind_weight: 18,
    mill_timer: 21,
    mill_timer_milliseconds: 300,
    mill_speed: 900,
    mill_feed: 60,
    pressure_profile: '9 bar',
    brew_temperature: 93,
    brew_temperature_time: 40,
    brew_temperature_time_milliseconds: 100,
    brew_time: 28,
    brew_time_milliseconds: 500,
    brew_quantity: 250,
    brew_quantity_type: BREW_QUANTITY_TYPES_ENUM.ML,
    coffee_type: 'Espresso',
    coffee_concentration: 'strong',
    coffee_first_drip_time: 6,
    coffee_first_drip_time_milliseconds: 200,
    coffee_blooming_time: 30,
    coffee_blooming_time_milliseconds: 700,
    rating: 4,
    note: 'fruity',
    tds: 9.5,
    brew_beverage_quantity: 36,
    brew_beverage_quantity_type: BREW_QUANTITY_TYPES_ENUM.ML,
    method_of_preparation_tools: ['tool-active'],
    water: 'water-1',
    bean_weight_in: 18.5,
    vessel: 'vessel-1',
    attachments: ['photo.jpg'],
    flow_profile: 'brews/flow.json',
    favourite: true,
    best_brew: true,
    preparationDeviceBrew: {
      type: PreparationDeviceType.XENIA,
      params: { scriptStartId: 2, nested: { value: 1 } },
    },
  });
  brew.config.uuid = 'brew-1';
  brew.config.unix_timestamp = 1700000000;
  brew.coordinates.latitude = 48.1;
  brew.coordinates.longitude = 11.5;
  brew.cupping.flavor = 8;
  brew.cupping.notes = 'clean';
  brew.cupped_flavor.custom_flavors = ['cherry'];
  brew.reference_flow_profile.uuid = 'brew-0';
  brew.customInformation.visualizer_id = 'visualizer-1';
  return brew;
}

/** The brew as the storage would write it. */
function stored(brew: Brew): Record<string, unknown> {
  return JSON.parse(JSON.stringify(brew)) as Record<string, unknown>;
}

describe('UIBrewHelper brew data', () => {
  let helper: UIBrewHelper;
  let settings: Settings;
  let beans: FakeStorage<Bean>;
  let mills: FakeStorage<Mill>;
  let preparations: FakeStorage<Preparation>;
  let brews: FakeStorage<Brew>;
  let settingsEvents: Subject<void>;
  let modalController: ClosingModalController;
  let presentCustomPopover: jasmine.Spy;
  let showConfirm: jasmine.Spy;
  let trackBulkEvents: jasmine.Spy;
  let connectedScale: { device_name: string } | null;
  let connectedPressureDevice: { device_name: string } | null;

  let waters: { name: string; config: { uuid: string } }[];
  let bean: Bean;
  let mill: Mill;
  let preparation: Preparation;

  /** Resolves bean, mill and preparation of the brew without the app storages. */
  function link(brew: Brew): Brew {
    spyOn(brew, 'getBean').and.callFake(() => bean);
    spyOn(brew, 'getMill').and.callFake(() => mill);
    spyOn(brew, 'getPreparation').and.callFake(() => preparation);
    return brew;
  }

  beforeEach(() => {
    settings = new Settings();
    settings.manage_parameters = allParameters(true);
    settingsEvents = new Subject<void>();

    bean = withUuid(new Bean(), 'bean-1');
    bean.internal_share_code = 'BEAN01';
    mill = withUuid(new Mill(), 'mill-1');
    mill.has_adjustable_feed = true;
    preparation = withUuid(new Preparation(), 'preparation-1');
    preparation.name = 'V60';
    preparation.tools = [
      tool('tool-active', false),
      tool('tool-archived', true),
    ];

    beans = new FakeStorage<Bean>();
    beans.entries = [bean];
    mills = new FakeStorage<Mill>();
    mills.entries = [mill];
    preparations = new FakeStorage<Preparation>();
    preparations.entries = [preparation];
    brews = new FakeStorage<Brew>();
    waters = [];

    modalController = new ClosingModalController();
    presentCustomPopover = jasmine.createSpy('presentCustomPopover');
    showConfirm = jasmine.createSpy('showConfirm');
    trackBulkEvents = jasmine.createSpy('trackBulkEvents');
    connectedScale = null;
    connectedPressureDevice = null;

    TestBed.configureTestingModule({
      providers: [
        {
          provide: BeanArchiveFlow,
          useValue: { archiveEmptied: () => Promise.resolve() },
        },
        UIBrewHelper,
        { provide: ModalController, useValue: modalController },
        { provide: UIToast, useValue: { showInfoToast: () => undefined } },
        { provide: UIBeanStorage, useValue: beans },
        { provide: UIMillStorage, useValue: mills },
        { provide: UIPreparationStorage, useValue: preparations },
        { provide: UIBrewStorage, useValue: brews },
        {
          provide: BrewPrefillStore,
          useValue: { index: () => prefillIndex([]) },
        },
        { provide: UIWaterStorage, useValue: { getByUUID: () => undefined } },
        { provide: BeanStore, useValue: { entries: () => beans.entries } },
        { provide: MillStore, useValue: { entries: () => mills.entries } },
        {
          provide: PreparationStore,
          useValue: { entries: () => preparations.entries },
        },
        { provide: WaterStore, useValue: { entries: () => waters } },
        {
          provide: UISettingsStorage,
          useValue: {
            attachOnEvent: () => settingsEvents.asObservable(),
            getSettings: () => settings,
          },
        },
        {
          provide: UIAlert,
          useValue: { presentCustomPopover, showConfirm },
        },
        { provide: UIAnalytics, useValue: { trackBulkEvents } },
        {
          provide: TranslateService,
          useValue: { instant: (key: string) => key },
        },
        {
          provide: UIHelper,
          useValue: {
            cloneData: (value: unknown) => StorageClass.cloneData(value),
          },
        },
        {
          provide: CoffeeBluetoothDevicesService,
          useValue: {
            getScale: () => connectedScale,
            getPressureDevice: () => connectedPressureDevice,
          },
        },
      ],
    });
    helper = TestBed.inject(UIBrewHelper);
  });

  describe('removing the values of hidden parameters before saving', () => {
    /** The fields each parameter owns, with the value that is left. */
    const clearedBy: Record<string, Record<string, unknown>> = {
      grind_size: { grind_size: '' },
      grind_weight: { grind_weight: 0 },
      mill_timer: { mill_timer: 0, mill_timer_milliseconds: 0 },
      mill_speed: { mill_speed: 0 },
      mill_feed: { mill_feed: 0 },
      pressure_profile: { pressure_profile: '' },
      brew_temperature: { brew_temperature: 0 },
      brew_temperature_time: {
        brew_temperature_time: 0,
        brew_temperature_time_milliseconds: 0,
      },
      brew_time: { brew_time: 0, brew_time_milliseconds: 0 },
      brew_quantity: { brew_quantity: 0 },
      coffee_type: { coffee_type: '' },
      coffee_concentration: { coffee_concentration: '' },
      coffee_first_drip_time: {
        coffee_first_drip_time: 0,
        coffee_first_drip_time_milliseconds: 0,
      },
      coffee_blooming_time: {
        coffee_blooming_time: 0,
        coffee_blooming_time_milliseconds: 0,
      },
      rating: { rating: 0 },
      note: { note: '' },
      tds: { tds: 0 },
      brew_beverage_quantity: { brew_beverage_quantity: 0 },
      method_of_preparation_tool: { method_of_preparation_tools: [] },
      water: { water: '' },
      bean_weight_in: { bean_weight_in: 0 },
      vessel: { vessel: '' },
    };
    const everythingCleared = Object.assign({}, ...Object.values(clearedBy));

    it('leaves the brew as it is while every parameter is shown', () => {
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual(stored(recordedBrew()));
    });

    // Saving a new brew empties what its hidden fields took over from the
    // last brew.
    describe('empties a value whose parameter is hidden', () => {
      for (const [parameter, cleared] of Object.entries(clearedBy)) {
        it(`${parameter} only empties ${Object.keys(cleared).join(', ')}`, () => {
          settings.manage_parameters[parameter] = false;
          const brew = link(recordedBrew());

          helper.cleanInvisibleBrewData(brew);

          expect(stored(brew)).toEqual({
            ...stored(recordedBrew()),
            ...cleared,
          });
        });
      }
    });

    it('keeps what timer and devices measured in this brew, also when the field is off', () => {
      settings.manage_parameters = allParameters(false);
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(
        brew,
        new Set(['brew_time', 'brew_beverage_quantity'] as const),
      );

      const original = stored(recordedBrew());
      expect(stored(brew)).toEqual({
        ...original,
        ...everythingCleared,
        brew_time: original.brew_time,
        brew_time_milliseconds: original.brew_time_milliseconds,
        brew_beverage_quantity: original.brew_beverage_quantity,
      });
    });

    it('keeps every time and quantity that was measured, also when the field is off', () => {
      settings.manage_parameters = allParameters(false);
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew, new Set(MEASURED_BREW_FIELDS));

      const original = stored(recordedBrew());
      expect(stored(brew)).toEqual({
        ...original,
        ...everythingCleared,
        brew_time: original.brew_time,
        brew_time_milliseconds: original.brew_time_milliseconds,
        coffee_blooming_time: original.coffee_blooming_time,
        coffee_blooming_time_milliseconds:
          original.coffee_blooming_time_milliseconds,
        coffee_first_drip_time: original.coffee_first_drip_time,
        coffee_first_drip_time_milliseconds:
          original.coffee_first_drip_time_milliseconds,
        brew_temperature_time: original.brew_temperature_time,
        brew_temperature_time_milliseconds:
          original.brew_temperature_time_milliseconds,
        brew_quantity: original.brew_quantity,
        brew_beverage_quantity: original.brew_beverage_quantity,
      });
    });

    it('empties nothing for the parameters that own no brew value', () => {
      const withoutValue = Object.keys(new ManageBrewParameter()).filter(
        (parameter) => !(parameter in clearedBy),
      );
      for (const parameter of withoutValue) {
        settings.manage_parameters[parameter] = false;
      }
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(withoutValue.sort()).toEqual([
        'attachments',
        'bean_type',
        'method_of_preparation',
        'mill',
        'set_custom_brew_time',
        'set_last_coffee_brew',
        'target_weight',
      ]);
      expect(stored(brew)).toEqual(stored(recordedBrew()));
    });

    it('keeps bean, mill, preparation, photos, graph, cupping and device data with every parameter hidden', () => {
      settings.manage_parameters = allParameters(false);
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      const original = stored(recordedBrew());
      expect(stored(brew)).toEqual({ ...original, ...everythingCleared });
      for (const kept of [
        'bean',
        'mill',
        'method_of_preparation',
        'attachments',
        'flow_profile',
        'reference_flow_profile',
        'cupping',
        'cupped_flavor',
        'config',
        'preparationDeviceBrew',
        'customInformation',
        'coordinates',
        'favourite',
        'best_brew',
        'brew_quantity_type',
        'brew_beverage_quantity_type',
      ]) {
        expect(stored(brew)[kept]).withContext(kept).toEqual(original[kept]);
      }
    });

    it('empties the grind time of a mill without a timer although the parameter is shown', () => {
      mill.has_timer = false;
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({
        ...stored(recordedBrew()),
        ...clearedBy.mill_timer,
      });
    });

    it('empties the mill speed of a mill without adjustable speed although the parameter is shown', () => {
      mill.has_adjustable_speed = false;
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({
        ...stored(recordedBrew()),
        ...clearedBy.mill_speed,
      });
    });

    it('empties the bean feed of a mill that does not say that it has one', () => {
      delete mill.has_adjustable_feed;
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({
        ...stored(recordedBrew()),
        ...clearedBy.mill_feed,
      });
    });

    it('follows the parameters of a preparation with custom parameters, not the settings', () => {
      preparation.use_custom_parameters = true;
      preparation.manage_parameters = allParameters(true);
      preparation.manage_parameters.rating = false;
      settings.manage_parameters = allParameters(false);
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({ ...stored(recordedBrew()), rating: 0 });
    });

    it('follows the settings while the preparation has no custom parameters', () => {
      preparation.use_custom_parameters = false;
      preparation.manage_parameters = allParameters(false);
      settings.manage_parameters.note = false;
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({ ...stored(recordedBrew()), note: '' });
    });

    describe('a brew with several beans', () => {
      function withParts(): Brew {
        const brew = link(recordedBrew());
        Object.assign(brew, {
          bean: '',
          grind_weight: 18,
          bean_weight_in: 18.5,
          bean_parts: [
            { bean: '', grind_weight: 4, bean_weight_in: 4 },
            { bean: 'bean-1', grind_weight: 14, bean_weight_in: 14.5 },
          ],
        });
        return brew;
      }

      it('keeps the weights of the parts when the weights are hidden', () => {
        settings.manage_parameters.grind_weight = false;
        settings.manage_parameters.bean_weight_in = false;
        const brew = withParts();

        helper.cleanInvisibleBrewData(brew);

        expect(brew.grind_weight).toBe(18);
        expect(brew.bean_weight_in).toBe(18.5);
      });

      it('saves the first real bean first, with the totals as the sums', () => {
        const brew = withParts();

        helper.cleanInvisibleBrewData(brew);

        expect(brew.bean).toBe('bean-1');
        expect(brew.grind_weight).toBe(18);
        expect(brew.bean_parts).toEqual([
          { bean: 'bean-1', grind_weight: 14, bean_weight_in: 14.5 },
          { bean: '', grind_weight: 4, bean_weight_in: 4 },
        ]);
      });

      it('keeps a total an older version changed and spreads it over the parts', () => {
        const brew = withParts();
        brew.grind_weight = 17;

        helper.cleanInvisibleBrewData(brew);

        expect(brew.bean).toBe('bean-1');
        expect(brew.grind_weight).toBe(17);
        expect(brew.bean_parts.map((_part) => _part.grind_weight)).toEqual([
          13.22, 3.78,
        ]);
      });
    });

    it('reads the settings anew for every brew', () => {
      const replaced = new Settings();
      replaced.manage_parameters = allParameters(true);
      replaced.manage_parameters.tds = false;
      settings = replaced;
      const brew = link(recordedBrew());

      helper.cleanInvisibleBrewData(brew);

      expect(stored(brew)).toEqual({ ...stored(recordedBrew()), tds: 0 });
    });
  });

  describe('copying a brew to repeat it', () => {
    /** What a new brew starts with and a repeated brew must not inherit. */
    function notInherited(): Record<string, unknown> {
      const fresh = stored(new Brew());
      return {
        config: fresh.config,
        attachments: fresh.attachments,
        cupping: fresh.cupping,
        cupped_flavor: fresh.cupped_flavor,
        flow_profile: fresh.flow_profile,
        reference_flow_profile: fresh.reference_flow_profile,
        customInformation: fresh.customInformation,
        favourite: fresh.favourite,
        best_brew: fresh.best_brew,
        coordinates: fresh.coordinates,
        // The form of a filter does not ask for it.
        coffee_first_drip_time: 0,
        coffee_first_drip_time_milliseconds: 0,
      };
    }

    it('takes over every brew value and starts photos, cupping, graph, location and identity anew', async () => {
      const source = link(recordedBrew());

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat).toBeInstanceOf(Brew);
      expect(stored(repeat)).toEqual({
        ...stored(recordedBrew()),
        ...notInherited(),
      });
      expect(repeat.flow_profile).toBe('');
      expect(repeat.config.uuid).toBe('');
      expect(repeat.attachments).toEqual([]);
      expect(repeat.coordinates).not.toBe(source.coordinates);
    });

    it('takes over target and reminders, and nothing that the shot has taught of the lag', async () => {
      const source = link(recordedBrew());
      settings.manage_parameters.target_weight = true;
      const reminders = {
        target: { on: false, before: 3, sound: true, vibration: false },
        own: [],
      };
      Object.assign(source, {
        target_weight: 36,
        target_ratio: 2,
        reminders,
        preparationDeviceBrew: {
          type: PreparationDeviceType.MOVE2,
          params: { stopAtWeight: 36, lag: { brew: 'x', used: 0.9 } },
        },
      });

      const repeat = await helper.copyBrewToRepeat(source);

      expect([repeat.target_weight, repeat.target_ratio]).toEqual([36, 2]);
      expect(repeat.reminders).toEqual(reminders);
      expect(repeat.preparationDeviceBrew.params as object).toEqual({
        stopAtWeight: 36,
      });
    });

    it('leaves the source brew as it was', async () => {
      const source = link(recordedBrew());

      await helper.copyBrewToRepeat(source);

      expect(stored(source)).toEqual(stored(recordedBrew()));
    });

    it('does not copy a brew whose bean is archived: it would be one without a bean', async () => {
      bean.finished = true;

      expect(
        await helper.copyBrewToRepeat(link(recordedBrew())),
      ).toBeUndefined();
      expect(helper.repeatBeansState(link(recordedBrew()))).toBe('archived');
    });

    describe('of several beans', () => {
      let other: Bean;

      function mixed(): Brew {
        const source = link(recordedBrew());
        source.bean = 'bean-1';
        source.grind_weight = 18;
        source.bean_weight_in = 0;
        source.bean_parts = [
          { bean: 'bean-1', grind_weight: 9 },
          { bean: 'bean-2', grind_weight: 9 },
        ];
        return source;
      }

      beforeEach(() => {
        other = withUuid(new Bean(), 'bean-2');
        beans.entries = [bean, other];
      });

      it('takes over each bean with its share', async () => {
        const source = mixed();

        const repeat = await helper.copyBrewToRepeat(source);

        expect(repeat.bean).toBe('bean-1');
        expect(repeat.grind_weight).toBe(18);
        expect(repeat.bean_parts).toEqual(source.bean_parts);
        expect(repeat.bean_parts).not.toBe(source.bean_parts);
      });

      it('does not copy the brew when the second or the first bean is archived', async () => {
        other.finished = true;
        expect(await helper.copyBrewToRepeat(mixed())).toBeUndefined();
        expect(helper.repeatBeansState(mixed())).toBe('archived');

        other.finished = false;
        bean.finished = true;
        expect(await helper.copyBrewToRepeat(mixed())).toBeUndefined();
        expect(helper.repeatBeansState(mixed())).toBe('archived');
      });

      it('does not copy a brew whose second bean was deleted', async () => {
        beans.entries = [bean];

        expect(await helper.copyBrewToRepeat(mixed())).toBeUndefined();
        expect(helper.repeatBeansState(mixed())).toBe('gone');
      });

      it('repeats as it is while every bean is open', () => {
        expect(helper.repeatBeansState(mixed())).toBe('open');
      });
    });

    describe('follows the switches for repeating', () => {
      /** A list of switches in which only these fields are repeated. */
      function repeating(...fields: string[]): RepeatBrewParameter {
        const list = new RepeatBrewParameter();
        for (const key of Object.keys(list)) {
          list[key] = key === 'repeat_coffee_active' || fields.includes(key);
        }
        return list;
      }

      it('leaves out rating and note while they are switched off', async () => {
        settings.repeat_coffee_parameters.rating = false;
        settings.repeat_coffee_parameters.note = false;

        const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

        expect(stored(repeat)).toEqual({
          ...stored(recordedBrew()),
          ...notInherited(),
          rating: 0,
          note: '',
        });
      });

      it('asks the preparation when it has switches of its own', async () => {
        settings.repeat_coffee_parameters = repeating('note');
        preparation.use_custom_parameters = true;
        preparation.manage_parameters = allParameters(true);
        preparation.repeat_coffee_parameters = repeating('rating');

        const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

        expect([repeat.rating, repeat.note]).toEqual([4, '']);
      });

      it('leaves out what is not in the form', async () => {
        settings.manage_parameters.tds = false;

        const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

        expect(repeat.tds).toBe(0);
      });

      it('leaves out what its form never asks for, although that is switched on', async () => {
        const { ESPRESSO, POUR_OVER } = PREPARATION_STYLE_TYPE;
        for (const [style_type, use_custom_parameters, water, drip] of [
          [ESPRESSO, false, 0, 6],
          [ESPRESSO, true, 0, 6],
          [POUR_OVER, false, 250, 0],
          // Then somebody has chosen the first drip for this method.
          [POUR_OVER, true, 250, 6],
        ] as const) {
          Object.assign(preparation, { style_type, use_custom_parameters });
          preparation.manage_parameters = allParameters(true);

          const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

          expect([repeat.brew_quantity, repeat.coffee_first_drip_time])
            .withContext(JSON.stringify({ style_type, use_custom_parameters }))
            .toEqual([water, drip]);
        }
      });

      it('leaves out speed and grind time of a mill that has neither by now', async () => {
        Object.assign(mill, { has_timer: false, has_adjustable_speed: false });

        const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

        expect([
          repeat.mill_speed,
          repeat.mill_timer,
          repeat.mill_timer_milliseconds,
        ]).toEqual([0, 0, 0]);
        expect(repeat.grind_size).toBe('12');
      });

      it('takes over bean, mill and preparation in any case', async () => {
        settings.repeat_coffee_parameters = repeating();
        const chosen = {
          bean: 'bean-1',
          mill: 'mill-1',
          method_of_preparation: 'preparation-1',
        };

        const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

        expect(valuesOfBrew(repeat)).toEqual({ ...EMPTY_VALUES, ...chosen });
      });
    });

    describe('made with one of several burrs of the mill', () => {
      /** The copy of a brew with these burrs, some of the mill being archived. */
      function copyWith(
        mill_burr: string | undefined,
        archived?: string,
      ): Promise<Brew> {
        mill.burrs = ['mill-1', 'ssp'].map((uuid) => ({
          config: { uuid, unix_timestamp: 1 },
          name: uuid,
          archived: uuid === archived,
        }));
        const brew = link(recordedBrew());
        if (mill_burr) {
          brew.mill_burr = mill_burr;
        }
        return helper.copyBrewToRepeat(brew);
      }

      it('takes over the burrs and their grind size', async () => {
        const onSsp = await copyWith('ssp');
        expect([onSsp.mill_burr, onSsp.grind_size]).toEqual(['ssp', '12']);

        const onOriginal = await copyWith(undefined);
        expect(onOriginal.mill_burr).toBe('mill-1');
        expect(onOriginal.grind_size).toBe('12');
      });

      it('leaves out archived burrs and their grind size', async () => {
        for (const repeat of [
          await copyWith('ssp', 'ssp'),
          await copyWith(undefined, 'mill-1'),
        ]) {
          expect('mill_burr' in repeat).toBeFalse();
          expect(repeat.grind_size).toBe('');
          expect(repeat.mill_speed).toBe(900);
          expect(repeat.mill_feed).toBe(60);
        }
      });
    });

    it('leaves out an archived mill but keeps its grind time and speed', async () => {
      mill.finished = true;

      const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

      expect(repeat.mill).toBe('');
      expect(repeat.bean).toBe('bean-1');
      expect(repeat.mill_timer).toBe(21);
      expect(repeat.mill_speed).toBe(900);
    });

    it('leaves out an archived preparation but keeps its active tools', async () => {
      preparation.finished = true;

      const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

      expect(repeat.method_of_preparation).toBe('');
      expect(repeat.method_of_preparation_tools).toEqual(['tool-active']);
    });

    it('leaves out an archived tool and keeps the active one', async () => {
      const source = link(recordedBrew());
      source.method_of_preparation_tools = ['tool-archived', 'tool-active'];

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat.method_of_preparation_tools).toEqual(['tool-active']);
      expect(source.method_of_preparation_tools).toEqual([
        'tool-archived',
        'tool-active',
      ]);
    });

    it('copies the machine data of a connected machine without sharing it', async () => {
      const source = link(recordedBrew());

      const repeat = await helper.copyBrewToRepeat(source);
      repeat.preparationDeviceBrew.params.nested.value = 99;

      expect(repeat.preparationDeviceBrew).not.toBe(
        source.preparationDeviceBrew,
      );
      expect(source.preparationDeviceBrew.params.nested.value).toBe(1);
    });

    it('leaves the shot of the machine with the brew it was imported into', async () => {
      const source = link(recordedBrew());
      source.preparationDeviceBrew = {
        type: PreparationDeviceType.GAGGIMATE,
        params: { shotId: 7, shotTimestamp: 1_790_000_000, profile: 'Lever' },
      };

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat.preparationDeviceBrew.params).toEqual({ profile: 'Lever' });
      expect(source.preparationDeviceBrew.params.shotId).toBe(7);
    });

    it('does not copy machine data of a brew without a machine', async () => {
      const source = link(recordedBrew());
      source.preparationDeviceBrew = {
        type: PreparationDeviceType.NONE,
        params: { leftover: true },
      };

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat.preparationDeviceBrew.type).toBe(
        PreparationDeviceType.NONE,
      );
      expect(repeat.preparationDeviceBrew.params).toBeUndefined();
    });

    it('copies a brew that was stored without machine data', async () => {
      const source = link(recordedBrew());
      source.preparationDeviceBrew = undefined;

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat.preparationDeviceBrew.type).toBe(
        PreparationDeviceType.NONE,
      );
    });

    it('does not copy a brew whose bean was deleted', async () => {
      beans.entries = [];

      expect(
        await helper.copyBrewToRepeat(link(recordedBrew())),
      ).toBeUndefined();
    });

    it('does not copy a brew whose preparation was deleted', async () => {
      preparations.entries = [];

      expect(
        await helper.copyBrewToRepeat(link(recordedBrew())),
      ).toBeUndefined();
    });

    it('does not copy a brew whose mill was deleted', async () => {
      mills.entries = [];

      expect(
        await helper.copyBrewToRepeat(link(recordedBrew())),
      ).toBeUndefined();
    });

    it('leaves out a tool that was removed from the preparation', async () => {
      const source = link(recordedBrew());
      source.method_of_preparation_tools = ['tool-removed', 'tool-active'];

      const repeat = await helper.copyBrewToRepeat(source);

      expect(repeat.method_of_preparation_tools).toEqual(['tool-active']);
    });

    it('takes over a tool that was stored without the archived flag', async () => {
      delete preparation.tools[0].archived;

      const repeat = await helper.copyBrewToRepeat(link(recordedBrew()));

      expect(repeat.method_of_preparation_tools).toEqual(['tool-active']);
    });
  });

  describe('noticing an emptied bean package', () => {
    let archiveEmptied: jasmine.Spy<BeanArchiveFlow['archiveEmptied']>;

    beforeEach(() => {
      archiveEmptied = spyOn(
        TestBed.inject(BeanArchiveFlow),
        'archiveEmptied',
      ).and.resolveTo();
    });

    function brewOf(beanUuid: string, dose: number, groundWeight = 0): Brew {
      const brew = new Brew();
      brew.bean = beanUuid;
      brew.bean_weight_in = dose;
      brew.grind_weight = groundWeight;
      brew.getBean = () => withUuid(new Bean(), beanUuid);
      return brew;
    }

    /** Whether the app asks about a bag of this weight. */
    async function consumed(weight: number): Promise<boolean> {
      bean.weight = weight;
      archiveEmptied.calls.reset();
      await helper.askAboutEmptiedBags([bean]);
      return archiveEmptied.calls.any();
    }

    it('never asks for a bean without a package weight', async () => {
      brews.entries = [brewOf('bean-1', 500)];

      expect(await consumed(0)).toBeFalse();
    });

    it('starts at exactly five grams left', async () => {
      brews.entries = [brewOf('bean-1', 18)];

      expect(await consumed(23.01)).toBeFalse();
      expect(await consumed(23)).toBeTrue();
      expect(await consumed(22.99)).toBeTrue();
    });

    it('counts a package that was used beyond its weight as consumed', async () => {
      brews.entries = [brewOf('bean-1', 18), brewOf('bean-1', 18)];

      expect(await consumed(20)).toBeTrue();
    });

    it('counts a small package as consumed before its first brew', async () => {
      expect(await consumed(5)).toBeTrue();
      expect(await consumed(5.01)).toBeFalse();
    });

    it('only counts the brews of this bean', async () => {
      brews.entries = [brewOf('bean-1', 18), brewOf('bean-2', 200)];

      // 200 g of the other bean would leave less than five grams of these.
      expect(await consumed(220)).toBeFalse();
      expect(await consumed(23.01)).toBeFalse();
      expect(await consumed(23)).toBeTrue();
    });

    it('counts only the share of this bean in a brew of several beans', async () => {
      const both = brewOf('bean-2', 0, 18);
      both.bean_parts = [
        { bean: 'bean-2', grind_weight: 9 },
        { bean: 'bean-1', grind_weight: 9 },
      ];
      brews.entries = [both];

      expect(await consumed(14.01)).toBeFalse();
      expect(await consumed(14)).toBeTrue();
    });

    it('counts the dose of a brew, and the ground weight only without a dose', async () => {
      // 18 (dose wins over 30 ground) + 17 (ground, no dose) = 35
      brews.entries = [brewOf('bean-1', 18, 30), brewOf('bean-1', 0, 17)];

      expect(await consumed(40.01)).toBeFalse();
      expect(await consumed(40)).toBeTrue();
    });

    describe('and offering to archive it', () => {
      beforeEach(() => {
        bean.weight = 20;
        brews.entries = [brewOf('bean-1', 18)];
      });

      it('opens the archive sheet at once with the grams left', async () => {
        await helper.askAboutEmptiedBags([bean]);

        expect(showConfirm).not.toHaveBeenCalled();
        expect(archiveEmptied).toHaveBeenCalledOnceWith(
          [{ bean, left: 2 }],
          false,
        );
      });

      it('asks about each bean of the brew once, in its order, and not about one that is gone or in the archive', async () => {
        const full = withUuid(new Bean(), 'bean-2');
        full.weight = 250;
        const other = withUuid(new Bean(), 'bean-3');
        other.weight = 4;
        const archived = withUuid(new Bean(), 'bean-4');
        Object.assign(archived, { weight: 3, finished: true });

        await helper.askAboutEmptiedBags([
          other,
          undefined,
          archived,
          full,
          bean,
          other,
        ]);

        const [[bags]] = archiveEmptied.calls.allArgs();
        expect(bags).toEqual([
          { bean: other, left: 4 },
          { bean, left: 2 },
        ]);
      });

      it('does not ask while more than five grams are left', async () => {
        bean.weight = 250;

        await helper.askAboutEmptiedBags([bean]);

        expect(archiveEmptied).not.toHaveBeenCalled();
      });
    });
  });

  describe('whether a brew can be started', () => {
    function archived<T extends { finished: boolean }>(entry: T): T {
      entry.finished = true;
      return entry;
    }

    it('allows brewing and importing with an active bean, preparation and mill', () => {
      expect(helper.canBrew()).toBeTrue();
      expect(helper.canBrewIfNotShowMessage()).toBeTrue();
      expect(helper.canImportBrew()).toBeTrue();
      expect(helper.canImportBrewIfNotShowMessage()).toBeTrue();
      expect(presentCustomPopover).not.toHaveBeenCalled();
    });

    it('refuses to brew without a bean, a preparation or a mill', () => {
      for (const missing of [beans, preparations, mills]) {
        const entries = missing.entries;
        missing.entries = [];

        expect(helper.canBrew()).toBeFalse();

        missing.entries = entries;
      }
    });

    it('does not count archived beans, preparations and mills', () => {
      for (const storage of [beans, preparations, mills]) {
        const entries = storage.entries;
        storage.entries = [
          archived(withUuid(new Bean(), 'archived')),
        ] as never[];

        expect(helper.canBrew()).toBeFalse();

        storage.entries = entries;
      }
    });

    it('imports a brew without a mill, but not without a bean or a preparation', () => {
      mills.entries = [];
      expect(helper.canImportBrew()).toBeTrue();
      expect(helper.canImportBrewIfNotShowMessage()).toBeTrue();
      expect(presentCustomPopover).not.toHaveBeenCalled();

      beans.entries = [archived(withUuid(new Bean(), 'archived'))];
      expect(helper.canImportBrew()).toBeFalse();
      beans.entries = [bean];
      preparations.entries = [];
      expect(helper.canImportBrewIfNotShowMessage()).toBeFalse();

      expect(presentCustomPopover).toHaveBeenCalledOnceWith(
        'CANT_IMPORT_BREW_TITLE',
        'CANT_IMPORT_BREW_DESCRIPTION',
        'UNDERSTOOD',
      );
    });

    it('remembers that brewing is possible until a storage announces a change', () => {
      expect(helper.canBrew()).toBeTrue();

      // Changed without an event, e.g. through the array of getAllEntries()
      beans.entries = [];
      expect(helper.canBrew()).toBeTrue();

      const storages: FakeStorage<IEntry>[] = [beans, preparations, mills];
      for (const storage of storages) {
        const entries = storage === beans ? [bean] : storage.entries;
        storage.change([]);
        expect(helper.canBrew()).toBeFalse();
        storage.change(entries);
        expect(helper.canBrew()).toBeTrue();
      }
    });

    it('checks again every time while brewing is not possible', () => {
      mills.entries = [];
      expect(helper.canBrew()).toBeFalse();

      mills.entries = [mill];

      expect(helper.canBrew()).toBeTrue();
    });
  });

  describe('sorting brews', () => {
    function brewAt(uuid: string, timestamp: number): Brew {
      const brew = withUuid(new Brew(), uuid);
      brew.config.unix_timestamp = timestamp;
      return brew;
    }
    const uuids = (list: Brew[]) => list.map((brew) => brew.config.uuid);

    it('puts the newest first and keeps brews of the same time in their order', () => {
      const list = [
        brewAt('old', 10),
        brewAt('same-a', 20),
        brewAt('new', 30),
        brewAt('same-b', 20),
      ];

      const sorted = UIBrewHelper.sortBrews(list);

      expect(uuids(sorted)).toEqual(['new', 'same-a', 'same-b', 'old']);
      expect(sorted).toBe(list);
    });

    it('leaves a list alone that has the newest first already', () => {
      const list = [brewAt('new', 30), brewAt('middle', 20), brewAt('old', 10)];

      expect(uuids(UIBrewHelper.sortBrews(list))).toEqual([
        'new',
        'middle',
        'old',
      ]);
    });
  });

  describe('field switches', () => {
    it('picks the preparation value for a preparation with custom parameters', () => {
      expect(helper.fieldVisible(true, false, true)).toBeFalse();
      expect(helper.fieldVisible(true, false, false)).toBeTrue();
    });
  });

  describe('repeating the last brew of a bean by its share code', () => {
    let brewsOfBean: Brew[];

    function brewAt(uuid: string, timestamp: number): Brew {
      const brew = withUuid(new Brew(), uuid);
      brew.config.unix_timestamp = timestamp;
      return link(brew);
    }

    function archivedPart(
      brew: Brew,
      part: 'getBean' | 'getMill' | 'getPreparation',
    ): Brew {
      (brew[part] as jasmine.Spy).and.returnValue({ finished: true });
      return brew;
    }

    beforeEach(() => {
      brewsOfBean = [];
      spyOn(UIBeanHelper, 'getInstance').and.returnValue({
        getAllBrewsForThisBean: (uuid: string) =>
          uuid === 'bean-1' ? brewsOfBean : [],
      } as unknown as UIBeanHelper);
    });

    it('repeats the newest brew whose bean, mill and preparation are active', async () => {
      const repeatable = brewAt('repeatable', 20);
      brewsOfBean = [
        brewAt('older', 10),
        archivedPart(brewAt('newest-archived-mill', 30), 'getMill'),
        repeatable,
      ];

      await helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');

      expect(modalController.opened).toEqual([
        jasmine.objectContaining({
          component: BrewAddComponent,
          componentProps: { brew_template: repeatable },
        }),
      ]);
    });

    it('opens an empty brew form for the bean when no brew can be repeated', async () => {
      brewsOfBean = [archivedPart(brewAt('archived-bean', 10), 'getBean')];

      await helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');

      expect(modalController.opened).toEqual([
        jasmine.objectContaining({
          component: BrewAddComponent,
          componentProps: { bean_preset: bean },
        }),
      ]);
    });

    it('does not repeat a brew whose preparation is archived', async () => {
      const repeatable = brewAt('repeatable', 10);
      brewsOfBean = [
        repeatable,
        archivedPart(
          brewAt('newest-archived-preparation', 30),
          'getPreparation',
        ),
      ];

      await helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');

      expect(modalController.opened[0].componentProps).toEqual({
        brew_template: repeatable,
      });
    });

    it('opens an empty brew form for a bean without brews', async () => {
      await helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');

      expect(modalController.opened[0].componentProps).toEqual({
        bean_preset: bean,
      });
    });

    it('does nothing for an unknown share code', async () => {
      await helper.repeatLastBrewForBeanByInternalShareCode('UNKNOWN');
      await helper.startBrewForBeanByInternalShareCode('UNKNOWN');

      expect(modalController.opened).toEqual([]);
      expect(presentCustomPopover).not.toHaveBeenCalled();
    });

    it('repeats a brew although no mill is active any more', async () => {
      const repeatable = brewAt('repeatable', 20);
      brewsOfBean = [repeatable];
      mills.entries = [];

      await helper.repeatLastBrewForBeanByInternalShareCode('BEAN01');

      expect(modalController.opened[0].componentProps).toEqual({
        brew_template: repeatable,
      });
      expect(presentCustomPopover).not.toHaveBeenCalled();
    });
  });

  describe('editing and rating a brew', () => {
    const dialogs = [
      {
        name: 'editing',
        component: BrewEditComponent,
        open: (brew: Brew) => helper.editBrew(brew),
      },
    ];

    it('opens the rating sheet with the brew and reads no stored brew after it', async () => {
      const handedIn = recordedBrew();
      const read = spyOn(brews, 'getByUUID').and.callThrough();

      await helper.rateBrew(handedIn);

      expect(modalController.opened).toEqual([
        jasmine.objectContaining({
          component: BrewRatingComponent,
          componentProps: { brew: handedIn },
        }),
      ]);
      expect(read).not.toHaveBeenCalled();
    });

    for (const dialog of dialogs) {
      it(`returns the stored brew after ${dialog.name}, not the one handed in`, async () => {
        const handedIn = recordedBrew();
        modalController.whileOpen = () => {
          const saved = recordedBrew();
          saved.rating = 5;
          brews.entries = [stored(saved) as unknown as Brew];
        };

        const returned = await dialog.open(handedIn);

        expect(modalController.opened).toEqual([
          jasmine.objectContaining({
            component: dialog.component,
            componentProps: { brew: handedIn },
          }),
        ]);
        expect(returned).toBeInstanceOf(Brew);
        expect(returned).not.toBe(handedIn);
        expect(returned.rating).toBe(5);
        expect(returned.config.uuid).toBe('brew-1');
        expect(handedIn.rating).toBe(4);
      });

      it(`known gap: returns an empty brew when the brew is gone after ${dialog.name}`, async () => {
        brews.entries = [];

        const returned = await dialog.open(recordedBrew());

        expect(stored(returned)).toEqual(stored(new Brew()));
      });
    }
  });

  describe('showing the brews of an entry', () => {
    let instant: jasmine.Spy;

    beforeEach(() => {
      instant = spyOn(TestBed.inject(TranslateService), 'instant').and.callFake(
        ((key: string, params: { name: string }) =>
          `${key}: ${Object.values(params).join()}`) as never,
      );
    });

    const nameOf = async (uuid: string | string[], type: string) => {
      await helper.showAssociatedBrews(uuid, type);
      return modalController.opened.at(-1).htmlAttributes?.['aria-label'];
    };

    it('names the dialog after the bean, grinder, method or water', async () => {
      waters = [{ name: 'Tap', config: { uuid: 'water-1' } }];
      bean.name = 'Kenya';
      mill.name = 'Comandante';

      expect(await nameOf('bean-1', 'bean')).toBe('A11Y.BREWS_OF: Kenya');
      expect(await nameOf('mill-1', 'mill')).toBe('A11Y.BREWS_OF: Comandante');
      expect(await nameOf('preparation-1', 'preparation')).toBe(
        'A11Y.BREWS_OF: V60',
      );
      expect(await nameOf('water-1', 'water')).toBe('A11Y.BREWS_OF: Tap');
      expect(modalController.opened.at(-1).componentProps).toEqual({
        uuid: 'water-1',
        type: 'water',
      });
    });

    it('names the brews of several bags as those of all bags of the coffee', async () => {
      bean.name = 'Kenya';

      expect(await nameOf(['bean-1', 'bean-2'], 'bean')).toBe(
        'BEAN_PACK_ALL_BREWS_DIALOG_SCREEN_READER: Kenya',
      );
      expect(modalController.opened.at(-1).componentProps).toEqual({
        uuid: ['bean-1', 'bean-2'],
        type: 'bean',
      });
    });

    it('leaves the dialog named by its title for an entry that is gone', async () => {
      expect(await nameOf('gone', 'bean')).toBeUndefined();
      expect(instant).not.toHaveBeenCalled();
    });
  });

  describe('tracking the used brew parameters', () => {
    const used = (name: string, preparationName = 'V60') => ({
      category: 'BREW',
      action: `PARAMETER_USED_${preparationName}`,
      name,
    });
    const customParameters = (active: boolean) => ({
      category: 'BREW',
      action: 'CUSTOM_PARAMETERS',
      name: active ? 'YES' : 'NO',
    });

    function trackedEvents(): unknown[] {
      expect(trackBulkEvents).toHaveBeenCalledTimes(1);
      return trackBulkEvents.calls.mostRecent().args[0] as unknown[];
    }

    beforeEach(() => {
      settings.manage_parameters = allParameters(false);
    });

    it('only tells that no custom parameters were used when no parameter is shown and no device is connected', () => {
      helper.logUsedBrewParameters(link(recordedBrew()));

      expect(trackedEvents()).toEqual([customParameters(false)]);
    });

    it('tells that the preparation has custom parameters, without its name', () => {
      preparation.name = 'Annas Bialetti';
      preparation.use_custom_parameters = true;
      preparation.manage_parameters = allParameters(false);

      helper.logUsedBrewParameters(link(recordedBrew()));

      expect(trackedEvents()).toEqual([customParameters(true)]);
    });

    it('sends one event per shown parameter of the settings', () => {
      settings.manage_parameters.brew_time = true;
      settings.manage_parameters.rating = true;

      helper.logUsedBrewParameters(link(recordedBrew()));

      expect(trackedEvents()).toEqual(
        jasmine.arrayWithExactContents([
          customParameters(false),
          used('brew_time'),
          used('rating'),
        ]),
      );
    });

    it('sends the parameters of a preparation with custom parameters instead', () => {
      settings.manage_parameters.brew_time = true;
      preparation.use_custom_parameters = true;
      preparation.manage_parameters = onlyParameter('tds');

      helper.logUsedBrewParameters(link(recordedBrew()));

      expect(trackedEvents()).toEqual([customParameters(true), used('tds')]);
    });

    // Privacy: the name the user gave the preparation and the advertised
    // names of the connected devices leave the device with these events.
    it('known gap: sends the preparation name and the names of connected devices', () => {
      preparation.name = 'Annas Bialetti';
      preparation.style_type = PREPARATION_STYLE_TYPE.ESPRESSO;
      connectedScale = { device_name: 'LUNAR-1A2B3C' };
      connectedPressureDevice = { device_name: 'PRS12345' };

      helper.logUsedBrewParameters(link(recordedBrew()), {
        ...NO_SUPPLIERS,
        weight: 'scale',
        pressure: 'pressureSensor',
      });

      expect(trackedEvents()).toEqual([
        customParameters(false),
        used('SCALE_DEVICE_LUNAR-1A2B3C', 'Annas Bialetti'),
        used('PRESSURE_DEVICE_PRS12345', 'Annas Bialetti'),
      ]);
    });

    it('leaves out a connected device that has measured nothing of the brew', () => {
      connectedScale = { device_name: 'LUNAR-1A2B3C' };
      connectedPressureDevice = { device_name: 'PRS12345' };
      const cases: readonly [Partial<Suppliers> | undefined, unknown[]][] = [
        [
          { weight: 'scale', pressure: 'machine' },
          [used('SCALE_DEVICE_LUNAR-1A2B3C')],
        ],
        [{ weight: 'machine', pressure: 'machine' }, []],
        [undefined, []],
      ];

      for (const [suppliers, devices] of cases) {
        trackBulkEvents.calls.reset();
        helper.logUsedBrewParameters(
          link(recordedBrew()),
          suppliers && { ...NO_SUPPLIERS, ...suppliers },
        );
        expect(trackedEvents())
          .withContext(JSON.stringify(suppliers))
          .toEqual([customParameters(false), ...devices]);
      }
    });

    // The only place where a whole brew reaches Matomo.
    it('sends no location of the brew, even with every parameter shown', () => {
      settings.manage_parameters = allParameters(true);
      settings.track_brew_coordinates = true;
      const brew = recordedBrew();
      brew.coordinates = {
        accuracy: 5,
        altitude: 34.5,
        altitudeAccuracy: 3,
        heading: null,
        latitude: 52.520008,
        longitude: 13.404954,
        speed: null,
      };

      helper.logUsedBrewParameters(link(brew));

      const sent = JSON.stringify(trackedEvents());
      for (const value of ['52.52', '13.40', '34.5']) {
        expect(sent).not.toContain(value);
      }
    });

    it('leaves out devices that have gone since they measured the brew', () => {
      settings.manage_parameters.note = true;

      helper.logUsedBrewParameters(link(recordedBrew()), {
        ...NO_SUPPLIERS,
        weight: 'scale',
        pressure: 'pressureSensor',
      });

      expect(trackedEvents()).toEqual([customParameters(false), used('note')]);
    });
  });
});

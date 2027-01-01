import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import type { StorageAddOptions } from '../../../classes/storageClass';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type { IHandoffEnvelope } from '../../../interfaces/brew/IHandoff';
import type { IMill } from '../../../interfaces/mill/iMill';
import {
  CREATABLE,
  defaultTakeover,
  type NameRule,
} from '../../../stores/brews/brew-handoff-default-rules';
import type { HandoffChoice } from '../../../stores/brews/brew-handoff-rules';
import { hasLegacyVessel } from '../../../stores/vessels/vessel-migration-rules';
import { decodeHandoffPayload } from '../../intentHandler/brew-handoff.decoder';
import { UIAlert } from '../../uiAlert';
import { UIBeanStorage } from '../../uiBeanStorage';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UIFileHelper } from '../../uiFileHelper';
import { UILog } from '../../uiLog';
import { UIMillStorage } from '../../uiMillStorage';
import { UIPreparationStorage } from '../../uiPreparationStorage';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { BrewImportService, type HandoffLinks } from '../brew-import.service';
import { HandoffQuestions } from '../handoff-questions.service';

function envelope(overrides: Partial<IHandoffEnvelope> = {}): IHandoffEnvelope {
  return {
    v: 1,
    app: { name: 'Any Sender', version: '1.0' },
    brew: {
      date: '2026-09-20T12:34:56.000Z',
      doseIn: { value: 18, unit: 'g' },
      waterIn: { value: 300, unit: 'ml' },
      beverageOut: { value: 240, unit: 'g' },
      brewTime: 210.25,
      temperature: 93,
      grindSize: '7.2',
      grinderRpm: 60,
      grinderName: 'Any grinder',
      preparationMethod: 'Any brewer',
      bloomTime: 35,
      firstDripTime: 12.5,
      note: 'A completed brew',
    },
    bean: { name: 'Any coffee' },
    flow: {
      fidelity: 'full',
      t: [0, 1000, 250],
      waterDispensed: [0, 125, 25],
      weight: [0, 50, 75],
      temperature: [91, 92, 93],
    },
    metrics: [
      {
        key: 'targetTemperature',
        name: 'Temperature',
        unit: '°C',
        kind: 'target',
        t: [0, 45000],
        v: [93, 91],
      },
      {
        key: 'measuredAgitation',
        name: 'Agitation',
        unit: 'rpm',
        kind: 'measured',
        t: [10000],
        v: [120],
      },
    ],
    imported: {
      source: 'any-sender',
      sourceName: 'Any Sender',
      sourceUrl: 'https://example.com/brews/1',
      device: 'Any brewer',
      schema: 1,
      params: { opaque: ['keep', 123] },
    },
    ...overrides,
  };
}

function entry<T extends Bean | Mill | Preparation>(
  model: T,
  name: string,
  uuid: string,
): T {
  model.name = name;
  model.config.uuid = uuid;
  return model;
}

function cloneBrew(brew: Brew): Brew {
  const cloned = new Brew();
  cloned.initializeByObject(JSON.parse(JSON.stringify(brew)));
  return cloned;
}

async function encodeEnvelopeForDecoder(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const reader = stream.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  for (;;) {
    const { done, value: chunk } = await reader.read();
    if (done) {
      break;
    }
    chunks.push(chunk);
    total += chunk.length;
  }

  const out = new Uint8Array(total);
  let offset = 0;
  chunks.forEach((chunk) => {
    out.set(chunk, offset);
    offset += chunk.length;
  });

  let binary = '';
  out.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

class MemoryBrewStorage {
  private entries: Brew[] = [];
  public failAdd = false;

  public addAndConfirm = jasmine
    .createSpy('addAndConfirm')
    .and.callFake(
      (
        brew: Brew,
        { uuid, unix_timestamp }: StorageAddOptions,
      ): Promise<{ entry: Brew; saved: boolean }> => {
        const stored = cloneBrew(brew);
        Object.assign(stored.config, { uuid, unix_timestamp });
        if (!this.failAdd) {
          this.entries.push(stored);
        }
        return Promise.resolve({
          entry: cloneBrew(stored),
          saved: !this.failAdd,
        });
      },
    );

  public readonly update = jasmine.createSpy('update');

  public getEntryByUUID(uuid: string): Brew {
    const stored = this.entries.find((entry) => entry.config.uuid === uuid);
    return stored ? cloneBrew(stored) : null;
  }

  public seed(brew: Brew): void {
    this.entries.push(cloneBrew(brew));
  }

  public count(): number {
    return this.entries.length;
  }

  public last(): Brew | undefined {
    return this.entries.at(-1);
  }
}

describe('BrewImportService', () => {
  let service: BrewImportService;
  let beanStorage: jasmine.SpyObj<UIBeanStorage>;
  let millStorage: jasmine.SpyObj<UIMillStorage>;
  let preparationStorage: jasmine.SpyObj<UIPreparationStorage>;
  let settingsStorage: jasmine.SpyObj<UISettingsStorage>;
  let brewStorage: MemoryBrewStorage;
  let fileHelper: jasmine.SpyObj<UIFileHelper>;
  let capacitor: boolean;
  let uiLog: jasmine.SpyObj<UILog>;
  let uiAlert: jasmine.SpyObj<UIAlert>;
  let settings: Settings;
  let beans: Bean[];
  let mills: Mill[];
  let preparations: Preparation[];

  beforeEach(() => {
    beanStorage = jasmine.createSpyObj('UIBeanStorage', [
      'getAllEntries',
      'getByUUID',
      'add',
      'addAndConfirm',
      'removeByUUID',
    ]);
    millStorage = jasmine.createSpyObj('UIMillStorage', [
      'getAllEntries',
      'add',
      'addAndConfirm',
      'removeByUUID',
    ]);
    preparationStorage = jasmine.createSpyObj('UIPreparationStorage', [
      'getAllEntries',
      'getByUUID',
      'add',
      'addAndConfirm',
      'removeByUUID',
    ]);
    settingsStorage = jasmine.createSpyObj('UISettingsStorage', [
      'getSettings',
    ]);
    brewStorage = new MemoryBrewStorage();
    fileHelper = jasmine.createSpyObj('UIFileHelper', [
      'replaceInternalFileFromText',
      'deleteInternalFile',
    ]);
    uiLog = jasmine.createSpyObj('UILog', ['log', 'warn', 'error']);
    fileHelper.replaceInternalFileFromText.and.resolveTo();
    fileHelper.deleteInternalFile.and.resolveTo();
    capacitor = true;

    uiAlert = jasmine.createSpyObj('UIAlert', ['showConfirm']);
    uiAlert.showConfirm.and.resolveTo('NO');

    beans = [entry(new Bean(), 'Any coffee', 'bean-1')];
    mills = [entry(new Mill(), 'Any grinder', 'mill-1')];
    preparations = [entry(new Preparation(), 'Any brewer', 'preparation-1')];

    beanStorage.getAllEntries.and.callFake(() => beans);
    beanStorage.getByUUID.and.callFake((uuid: string) =>
      beans.find((bean) => bean.config.uuid === uuid),
    );
    beanStorage.add.and.callFake((bean: Bean): Promise<Bean> => {
      bean.config.uuid = 'bean-created';
      beans.push(bean);
      return Promise.resolve(bean);
    });
    beanStorage.addAndConfirm.and.callFake(
      (bean: Bean): Promise<{ entry: Bean; saved: boolean }> => {
        bean.config.uuid = 'bean-created';
        beans.push(bean);
        return Promise.resolve({ entry: bean, saved: true });
      },
    );
    beanStorage.removeByUUID.and.callFake((uuid: string): Promise<boolean> => {
      const index = beans.findIndex((bean) => bean.config.uuid === uuid);
      if (index < 0) {
        return Promise.resolve(false);
      }
      beans.splice(index, 1);
      return Promise.resolve(true);
    });
    millStorage.getAllEntries.and.callFake(() => mills);
    millStorage.addAndConfirm.and.callFake(
      (mill: Mill): Promise<{ entry: Mill; saved: boolean }> => {
        mill.config.uuid = 'mill-created';
        mills.push(mill);
        return Promise.resolve({ entry: mill, saved: true });
      },
    );
    millStorage.removeByUUID.and.callFake((uuid: string): Promise<boolean> => {
      const index = mills.findIndex((mill) => mill.config.uuid === uuid);
      if (index < 0) {
        return Promise.resolve(false);
      }
      mills.splice(index, 1);
      return Promise.resolve(true);
    });
    preparationStorage.getAllEntries.and.callFake(() => preparations);
    preparationStorage.getByUUID.and.callFake((uuid: string) =>
      preparations.find((preparation) => preparation.config.uuid === uuid),
    );
    preparationStorage.addAndConfirm.and.callFake(
      (
        preparation: Preparation,
      ): Promise<{ entry: Preparation; saved: boolean }> => {
        preparation.config.uuid = 'preparation-created';
        preparations.push(preparation);
        return Promise.resolve({ entry: preparation, saved: true });
      },
    );
    preparationStorage.removeByUUID.and.callFake(
      (uuid: string): Promise<boolean> => {
        const index = preparations.findIndex(
          (preparation) => preparation.config.uuid === uuid,
        );
        if (index < 0) {
          return Promise.resolve(false);
        }
        preparations.splice(index, 1);
        return Promise.resolve(true);
      },
    );

    settings = new Settings();
    settings.graph_colors.customTrace.active.light = '#123456';
    settings.graph_colors.customTrace.active.dark = '#abcdef';
    settingsStorage.getSettings.and.returnValue(settings);

    (UIBeanStorage as any).instance = beanStorage;
    UIPreparationStorage.instance = preparationStorage;
    BrewInstanceHelper.setEntryAmountBackToZero();

    const translate = jasmine.createSpyObj('TranslateService', ['instant']);
    translate.instant.and.callFake((key: string) => {
      if (key === 'BREW_IMPORT_METRIC_TARGET') {
        return 'Target';
      }
      if (key === 'BREW_IMPORT_METRIC_MEASURED') {
        return 'Measured';
      }
      return key;
    });

    TestBed.configureTestingModule({
      providers: [
        BrewImportService,
        { provide: UIBeanStorage, useValue: beanStorage },
        { provide: UIMillStorage, useValue: millStorage },
        { provide: UIPreparationStorage, useValue: preparationStorage },
        { provide: UIBrewStorage, useValue: brewStorage },
        { provide: UIFileHelper, useValue: fileHelper },
        { provide: Platform, useValue: { is: () => capacitor } },
        { provide: UILog, useValue: uiLog },
        { provide: UISettingsStorage, useValue: settingsStorage },
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        { provide: TranslateService, useValue: translate },
      ],
    });

    service = TestBed.inject(BrewImportService);
  });

  afterEach(() => {
    (UIBeanStorage as any).instance = undefined;
    UIPreparationStorage.instance = undefined;
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  const stock = () => ({
    beans: beanStorage.getAllEntries(),
    preparations: preparationStorage.getAllEntries(),
    mills: millStorage.getAllEntries() as IMill[],
  });

  function offers(
    of: HandoffChoice['of'],
    handoff: IHandoffEnvelope,
    nameRule: NameRule = 'single',
  ): boolean {
    return CREATABLE[of](handoff, stock(), nameRule);
  }

  /** The brew and what it is linked to without asking for anything. */
  function linked(handoff: IHandoffEnvelope): [IHandoffEnvelope, HandoffLinks] {
    const { envelopes, choices } = defaultTakeover(
      [handoff],
      stock(),
      new Map(),
    );
    const links: HandoffLinks = {};
    for (const { of, to } of choices) {
      if (to && 'uuid' in to) {
        links[of] = to.uuid;
        links.burr ??= to.burr;
      }
    }
    return [envelopes[0], links];
  }

  const build = (handoff: IHandoffEnvelope) =>
    service.build(...linked(handoff));

  // Rejects as well when nothing can be linked.
  const importBrew = async (handoff: IHandoffEnvelope) =>
    service.import(...linked(handoff));

  /** All that a link of one brew does, and the brew as it is stored. */
  async function askAndTake(handoff: IHandoffEnvelope) {
    const choose = await TestBed.inject(HandoffQuestions).ask(
      [handoff],
      'single',
    );
    const asked = choose();
    const taken = await service.take(asked.envelopes, asked.choices);
    if ('choose' in taken) {
      throw new Error(`Nothing chosen for ${taken.choose.join()}`);
    }
    return {
      brew: brewStorage.last(),
      outcome: taken.brews[0],
      left: taken.left,
    };
  }

  it('maps a full envelope onto brew fields and pins quantity types to host enum keys', () => {
    const result = build(envelope());

    expect(result.brew.grind_weight).toBe(18);
    expect(result.brew.brew_quantity).toBe(300);
    expect(result.brew.brew_quantity_type).toBe('ML');
    expect(result.brew.brew_beverage_quantity).toBe(240);
    expect(result.brew.brew_beverage_quantity_type).toBe('GR');
    expect(result.brew.brew_time).toBe(210);
    expect(result.brew.brew_time_milliseconds).toBe(250);
    expect(result.brew.brew_temperature).toBe(93);
    expect(result.brew.grind_size).toBe('7.2');
    expect(result.brew.mill_speed).toBe(60);
    expect(result.brew.coffee_first_drip_time).toBe(12);
    expect(result.brew.coffee_first_drip_time_milliseconds).toBe(500);
    expect(result.brew.coffee_blooming_time).toBe(35);
    expect(result.brew.note).toBe('A completed brew');
    expect(result.brew.config.unix_timestamp).toBe(1789907696);
  });

  it('gives the brew no vessel: a shared brew carries none', () => {
    const { brew } = build(envelope());

    expect(brew.vessel).toBe('');
    expect(hasLegacyVessel(JSON.parse(JSON.stringify(brew)))).toBeFalse();
  });

  it('carries a rating across and leaves an unrated brew at zero', () => {
    expect(
      build(envelope({ brew: { ...envelope().brew, rating: 4 } })).brew.rating,
    ).toBe(4);
    expect(build(envelope()).brew.rating).toBe(0);
  });

  /**
   * Clamped rather than rescaled: stretching a 4 into an 8 because this
   * install counts to ten would put a verdict in the diary that nobody gave.
   */
  it('holds an incoming rating to the scale this user has set', () => {
    settings.brew_rating = 3;

    expect(
      build(envelope({ brew: { ...envelope().brew, rating: 5 } })).brew.rating,
    ).toBe(3);
  });

  it('splits fractional bloom and first-drip times into seconds and milliseconds', () => {
    const result = build(
      envelope({
        brew: {
          ...envelope().brew,
          bloomTime: 35.75,
          firstDripTime: 12.125,
        },
      }),
    );

    expect(result.brew.coffee_blooming_time).toBe(35);
    expect(result.brew.coffee_blooming_time_milliseconds).toBe(750);
    expect(result.brew.coffee_first_drip_time).toBe(12);
    expect(result.brew.coffee_first_drip_time_milliseconds).toBe(125);
  });

  it('carries rounded millisecond overflow into the seconds field', () => {
    const result = build(
      envelope({
        brew: {
          ...envelope().brew,
          brewTime: 0.9995,
        },
      }),
    );

    expect(result.brew.brew_time).toBe(1);
    expect(result.brew.brew_time_milliseconds).toBe(0);
  });

  it('reconstructs flow samples from deltas and converts decigrams to grams', () => {
    const result = build(envelope());

    expect(result.brewFlow.weight.map((sample) => sample.timestamp)).toEqual([
      '00:00:00.000',
      '00:00:01.000',
      '00:00:01.250',
    ]);
    expect(
      result.brewFlow.weight.map((sample) => sample.actual_weight),
    ).toEqual([0, 5, 12.5]);
    expect(result.brewFlow.weight.map((sample) => sample.old_weight)).toEqual([
      0, 0, 5,
    ]);
    expect(
      result.brewFlow.weight.map((sample) => sample.actual_smoothed_weight),
    ).toEqual([0, 5, 12.5]);
    expect(
      result.brewFlow.weight.map((sample) => sample.not_mutated_weight),
    ).toEqual([0, 5, 12.5]);
    expect(
      result.brewFlow.waterDispensed.map((sample) => sample.actual),
    ).toEqual([0, 12.5, 15]);
    expect(result.brewFlow.waterDispensed.map((sample) => sample.old)).toEqual([
      0, 0, 12.5,
    ]);
    expect(
      result.brewFlow.temperatureFlow.map(
        (sample) => sample.actual_temperature,
      ),
    ).toEqual([91, 92, 93]);
    expect(
      result.brewFlow.temperatureFlow.map((sample) => sample.old_temperature),
    ).toEqual([0, 91, 92]);
  });

  it('rejects flow deltas whose cumulative timestamp exceeds one day', () => {
    expect(() =>
      build(
        envelope({
          flow: {
            fidelity: 'full',
            t: [86400000, 1],
            waterDispensed: [0, 100],
            weight: [0, 50],
          },
        }),
      ),
    ).toThrowError(
      'Envelope flow.t cumulative timestamp must be at most 86400000',
    );
  });

  it('rejects flow deltas whose cumulative water total overflows', () => {
    expect(() =>
      build(
        envelope({
          flow: {
            fidelity: 'full',
            t: [0, 1000],
            waterDispensed: [Number.MAX_VALUE, Number.MAX_VALUE],
            weight: [0, 0],
          },
        }),
      ),
    ).toThrowError(
      'Envelope flow.waterDispensed cumulative total must be at most 100000',
    );
  });

  it('rejects flow deltas whose cumulative weight total overflows', () => {
    expect(() =>
      build(
        envelope({
          flow: {
            fidelity: 'full',
            t: [0, 1000],
            waterDispensed: [0, 0],
            weight: [Number.MAX_VALUE, Number.MAX_VALUE],
          },
        }),
      ),
    ).toThrowError(
      'Envelope flow.weight cumulative total must be at most 100000',
    );
  });

  it('accepts a single flow sample', () => {
    const result = build(
      envelope({
        flow: {
          fidelity: 'downsampled',
          t: [125],
          waterDispensed: [34],
          weight: [12],
        },
      }),
    );

    expect(result.brewFlow.weight).toEqual([
      jasmine.objectContaining({
        timestamp: '00:00:00.125',
        actual_weight: 1.2,
        old_weight: 0,
      }),
    ]);
    expect(result.brewFlow.waterDispensed).toEqual([
      jasmine.objectContaining({ actual: 3.4, old: 0 }),
    ]);
  });

  it('accepts an empty flow array without inventing samples', () => {
    const result = build(
      envelope({
        flow: {
          fidelity: 'full',
          t: [],
          waterDispensed: [],
          weight: [],
        },
        metrics: undefined,
      }),
    );

    expect(result.brewFlow.weight).toEqual([]);
    expect(result.brewFlow.waterDispensed).toEqual([]);
    expect(result.brewFlow.temperatureFlow).toEqual([]);
    expect(result.brewFlow.customMetrics).toEqual({});
  });

  it('maps metrics to custom metric series and axes with translated prefixes deferred to render time', () => {
    const result = build(envelope());

    expect(Object.keys(result.brewFlow.customMetrics)).toContain(
      'targetTemperature',
    );
    expect(result.brewFlow.customMetrics.targetTemperature).toEqual([
      { value: 93, timestamp: '00:00:00.000', brew_time: '0.000' },
      { value: 91, timestamp: '00:00:45.000', brew_time: '45.000' },
    ]);
    expect(
      result.brewFlow.customAxes.find(
        (axis) => axis.key === 'targetTemperature',
      ),
    ).toEqual(
      jasmine.objectContaining({
        key: 'targetTemperature',
        namePrefix: 'BREW_IMPORT_METRIC_TARGET',
        name: 'Temperature',
        unit: '°C',
        colorLight: '#123456',
        colorDark: '#abcdef',
      }),
    );
  });

  it('keeps target and measured metric claims distinguishable in axis metadata', () => {
    const result = build(envelope());

    const target = result.brewFlow.customAxes.find(
      (axis) => axis.key === 'targetTemperature',
    );
    const measured = result.brewFlow.customAxes.find(
      (axis) => axis.key === 'measuredAgitation',
    );

    expect(target.namePrefix).toBe('BREW_IMPORT_METRIC_TARGET');
    expect(target.name).toBe('Temperature');
    expect(measured.namePrefix).toBe('BREW_IMPORT_METRIC_MEASURED');
    expect(measured.name).toBe('Agitation');
  });

  it('links a bean whose name matches an existing entry without duplicating it', () => {
    const result = build(envelope());

    expect(result.brew.bean).toBe('bean-1');
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('links a bean that arrived while the prompt was open instead of creating a second', async () => {
    // The URL listener does not await one handoff before starting the next, so
    // a second import of the same coffee can create the bean while this prompt
    // is still open. Both would otherwise create one.
    beans = [];
    uiAlert.showConfirm.and.callFake(async () => {
      beans.push(entry(new Bean(), 'Pod coffee', 'bean-concurrent'));
      return 'YES';
    });
    const handoff = envelope({
      bean: { name: 'Pod coffee', origin: 'Ethiopia' },
    });

    const { brew } = await askAndTake(handoff);

    expect(beanStorage.addAndConfirm.calls.count()).toBe(0);
    expect(brew.bean).toBe('bean-concurrent');
  });

  it('creates a pod bean with full metadata before build links the brew by name', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        roaster: 'Drop Coffee',
        roastingDate: '2026-09-01',
        origin: 'Ethiopia',
        region: 'Guji',
        farm: 'Shakiso',
        farmer: 'Alemu',
        elevation: '1950',
        process: 'Washed',
        variety: 'Heirloom',
        aromatics: 'Jasmine',
        note: 'Bright and floral',
        beanMix: 'Single Origin',
        decaffeinated: true,
        imageUrl: 'https://example.com/pod.jpg',
      },
    });

    const result = await askAndTake(handoff);
    const created = beans.find((bean) => bean.config.uuid === 'bean-created');

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
        'BREW_IMPORT_CREATE_BEAN_TITLE',
        true,
        { name: 'Pod coffee' },
      ],
    ]);
    expect(created.name).toBe('Pod coffee');
    expect(created.roaster).toBe('Drop Coffee');
    expect(created.roastingDate).toBe('2026-09-01');
    expect(created.note).toBe('Bright and floral');
    expect(created.aromatics).toBe('Jasmine');
    expect(String(created.beanMix)).toBe('SINGLE_ORIGIN');
    expect(created.decaffeinated).toBe(true);
    expect(created.attachments).toEqual([]);
    expect(created.bean_information).toEqual([
      jasmine.objectContaining({
        country: 'Ethiopia',
        region: 'Guji',
        farm: 'Shakiso',
        farmer: 'Alemu',
        elevation: '1950',
        processing: 'Washed',
        variety: 'Heirloom',
      }),
    ]);
    expect(result.brew.bean).toBe('bean-created');
    expect(result.brew.note).toBe('A completed brew');
  });

  it('creates a bean from a pod that names only its roaster', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');
    const handoff = envelope({
      bean: { name: 'Pod coffee', roaster: 'Drop Coffee' },
    });

    await askAndTake(handoff);
    const created = beans.find((bean) => bean.config.uuid === 'bean-created');

    expect(created.roaster).toBe('Drop Coffee');
    // A roaster is detail, so it alone clears the bar a bare name does not.
    expect(created.bean_information).toEqual([]);
  });

  it('leaves a created bean caffeinated when the pod does not say', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');
    const handoff = envelope({
      bean: { name: 'Pod coffee', origin: 'Ethiopia' },
    });

    await askAndTake(handoff);
    const created = beans.find((bean) => bean.config.uuid === 'bean-created');

    expect(created.decaffeinated).toBe(false);
    expect(created.roaster).toBe('');
    expect(created.roastingDate).toBe('');
  });

  it('does not clean up after a handoff bean whose save did not persist before later name matching can see it', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');
    beanStorage.addAndConfirm.and.callFake(
      (bean: Bean): Promise<{ entry: Bean; saved: boolean }> => {
        bean.config.uuid = 'bean-created';
        return Promise.resolve({ entry: bean, saved: false });
      },
    );
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
      },
    });

    expect((await askAndTake(handoff)).outcome).toBe('failed');
    expect(uiLog.error.calls.allArgs()).toEqual([
      [
        'Import brews from handoff link failed: Handoff bean creation failed: bean-created',
      ],
    ]);
    const result = build(handoff);

    expect(beanStorage.addAndConfirm.calls.count()).toBe(1);
    expect(beanStorage.removeByUUID.calls.count()).toBe(0);
    expect(beans.map((bean) => bean.config.uuid)).toEqual(['bean-fallback']);
    expect(result.brew.bean).toBe('bean-fallback');
    expect(result.brew.note).toBe(
      'A completed brew\n\nBean not linked: "Pod coffee" (no match). Using "Fallback coffee".',
    );
    expect(beanStorage.add.calls.count()).toBe(0);
    expect(brewStorage.addAndConfirm.calls.count()).toBe(0);
    expect(brewStorage.update.calls.count()).toBe(0);
  });

  it('names no bean as left behind when its save fails', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');
    beanStorage.addAndConfirm.and.callFake(
      (bean: Bean): Promise<{ entry: Bean; saved: boolean }> => {
        bean.config.uuid = 'bean-created';
        return Promise.resolve({ entry: bean, saved: false });
      },
    );

    const { outcome, left } = await askAndTake(
      envelope({
        bean: {
          name: 'Pod coffee',
          origin: 'Ethiopia',
        },
      }),
    );

    expect(outcome).toBe('failed');
    expect(left).toEqual([]);
  });

  it('does not prompt when pod metadata names an existing bean', async () => {
    await askAndTake(
      envelope({
        bean: {
          name: 'Any coffee',
          origin: 'Ethiopia',
          process: 'Washed',
        },
      }),
    );

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(beanStorage.add.calls.count()).toBe(0);
    expect(beanStorage.addAndConfirm.calls.count()).toBe(0);
  });

  it('does not let an archived coffee block creating one in a batch', () => {
    const archived = entry(new Bean(), 'Pod coffee', 'bean-archived');
    archived.finished = true;
    beans = [archived];
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Natural',
      },
    });

    expect(offers('bean', handoff, 'exact')).toBe(true);
  });

  it('still treats an active coffee of the same name as already present', () => {
    beans = [entry(new Bean(), 'Pod coffee', 'bean-active')];
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Natural',
      },
    });

    expect(offers('bean', handoff, 'exact')).toBe(false);
  });

  it('does not offer to create a coffee the user already has twice over', async () => {
    beans = [
      entry(new Bean(), 'Pod coffee', 'bean-one'),
      entry(new Bean(), 'Pod coffee', 'bean-two'),
    ];
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Natural',
      },
    });

    await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('does not prompt when pod metadata matches an existing bean by widened name', async () => {
    beans = [entry(new Bean(), 'Pod coffee Natural', 'bean-natural')];
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Natural',
      },
    });

    const result = await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(beanStorage.add.calls.count()).toBe(0);
    expect(result.brew.bean).toBe('bean-natural');
    expect(result.brew.note).toContain(
      'Bean linked to "Pod coffee Natural" from "Pod coffee".',
    );
  });

  it('does not prompt or create when pod metadata has ambiguous widened bean matches', async () => {
    beans = [
      entry(new Bean(), 'Pod coffee Washed', 'bean-washed'),
      entry(new Bean(), 'Pod coffee Natural', 'bean-natural'),
    ];
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Natural',
      },
    });

    const result = await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(beanStorage.add.calls.count()).toBe(0);
    expect(beanStorage.addAndConfirm.calls.count()).toBe(0);
    expect(result.brew.bean).toBe('bean-natural');
    expect(result.brew.note).toContain(
      'Bean not linked: "Pod coffee" (multiple matches). Using "Pod coffee Natural".',
    );
  });

  it('does not prompt when the bean hint only contains a name', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];

    await askAndTake(envelope({ bean: { name: 'Pod coffee' } }));

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('keeps the existing fallback note when bean creation is declined', async () => {
    beans = [
      entry(new Bean(), 'Zed coffee', 'bean-z'),
      entry(new Bean(), 'Alpha coffee', 'bean-a'),
    ];
    uiAlert.showConfirm.and.resolveTo('NO');
    const handoff = envelope({
      bean: {
        name: 'Pod coffee',
        origin: 'Ethiopia',
        process: 'Washed',
      },
    });

    const result = await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.count()).toBe(1);
    expect(beanStorage.add.calls.count()).toBe(0);
    expect(result.brew.bean).toBe('bean-a');
    expect(result.brew.note).toBe(
      'A completed brew\n\nBean not linked: "Pod coffee" (no match). Using "Alpha coffee".',
    );
  });

  it('includes the bean name in the creation prompt', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('NO');

    await askAndTake(
      envelope({
        bean: {
          name: 'Pod coffee',
          origin: 'Ethiopia',
        },
      }),
    );

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
        'BREW_IMPORT_CREATE_BEAN_TITLE',
        true,
        { name: 'Pod coffee' },
      ],
    ]);
  });

  it('shortens long bean names in the creation prompt', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('NO');

    await askAndTake(
      envelope({
        bean: {
          name: 'x'.repeat(512),
          origin: 'Ethiopia',
        },
      }),
    );

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
        'BREW_IMPORT_CREATE_BEAN_TITLE',
        true,
        { name: `${'x'.repeat(57)}...` },
      ],
    ]);
  });

  it('accepts bean mix enum keys sent verbatim by a handoff sender', async () => {
    const cases = [
      { incoming: 'SINGLE_ORIGIN', expected: 'SINGLE_ORIGIN' },
      { incoming: 'BLEND', expected: 'BLEND' },
      { incoming: 'UNKNOWN', expected: 'UNKNOWN' },
    ];
    uiAlert.showConfirm.and.resolveTo('YES');

    for (const [index, testCase] of cases.entries()) {
      beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];

      await askAndTake(
        envelope({
          bean: {
            name: `Pod coffee ${index}`,
            origin: 'Ethiopia',
            beanMix: testCase.incoming,
          },
        }),
      );

      const created = beans.find((bean) => bean.config.uuid === 'bean-created');
      expect(String(created.beanMix)).toBe(testCase.expected);
    }
  });

  it('accepts bean mix enum keys when the default locale lowercases I differently', async () => {
    const originalToLocaleLowerCase = String.prototype.toLocaleLowerCase;
    const originalToLowerCase = String.prototype.toLowerCase;
    String.prototype.toLocaleLowerCase = function (
      locales?: string | string[],
    ): string {
      if (
        locales === 'en-US' ||
        (Array.isArray(locales) && locales.includes('en-US'))
      ) {
        return originalToLocaleLowerCase.call(this, locales);
      }
      return originalToLocaleLowerCase.call(this, 'tr');
    };
    String.prototype.toLowerCase = function (): string {
      return originalToLocaleLowerCase.call(this, 'tr');
    };

    try {
      beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
      uiAlert.showConfirm.and.resolveTo('YES');

      await askAndTake(
        envelope({
          bean: {
            name: 'Pod coffee',
            origin: 'Ethiopia',
            beanMix: 'SINGLE_ORIGIN',
          },
        }),
      );

      const created = beans.find((bean) => bean.config.uuid === 'bean-created');
      expect(String(created.beanMix)).toBe('SINGLE_ORIGIN');
    } finally {
      String.prototype.toLocaleLowerCase = originalToLocaleLowerCase;
      String.prototype.toLowerCase = originalToLowerCase;
    }
  });

  it('keeps accepting human bean mix labels and shorthand', async () => {
    const cases = [
      { incoming: 'Single Origin', expected: 'SINGLE_ORIGIN' },
      { incoming: 'single', expected: 'SINGLE_ORIGIN' },
      { incoming: 'Blend', expected: 'BLEND' },
      { incoming: 'Unknown', expected: 'UNKNOWN' },
    ];
    uiAlert.showConfirm.and.resolveTo('YES');

    for (const [index, testCase] of cases.entries()) {
      beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];

      await askAndTake(
        envelope({
          bean: {
            name: `Pod coffee ${index}`,
            origin: 'Ethiopia',
            beanMix: testCase.incoming,
          },
        }),
      );

      const created = beans.find((bean) => bean.config.uuid === 'bean-created');
      expect(String(created.beanMix)).toBe(testCase.expected);
    }
  });

  it('falls back to an unknown bean mix instead of storing unknown handoff wording', async () => {
    beans = [entry(new Bean(), 'Fallback coffee', 'bean-fallback')];
    uiAlert.showConfirm.and.resolveTo('YES');

    await askAndTake(
      envelope({
        bean: {
          name: 'Pod coffee',
          origin: 'Ethiopia',
          beanMix: 'garbage',
        },
      }),
    );

    const created = beans.find((bean) => bean.config.uuid === 'bean-created');
    expect(String(created.beanMix)).toBe('UNKNOWN');
    expect(String(created.beanMix)).not.toBe('garbage');
  });

  it('falls back to the first active bean for a missing bean and does not create one', () => {
    beans = [
      entry(new Bean(), 'Zed coffee', 'bean-z'),
      entry(new Bean(), 'Alpha coffee', 'bean-a'),
    ];

    const result = build(envelope({ bean: { name: 'Unknown coffee' } }));

    expect(result.brew.bean).toBe('bean-a');
    expect(result.brew.note).toBe(
      'A completed brew\n\nBean not linked: "Unknown coffee" (no match). Using "Alpha coffee".',
    );
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('will not link an archived bean, even on an exact name match', () => {
    const beans = [
      entry(new Bean(), 'Ethiopia Guji', 'bean-old'),
      entry(new Bean(), 'Alpha coffee', 'bean-a'),
    ];
    beans[0].finished = true;
    beanStorage.getAllEntries.and.returnValue(beans);
    beanStorage.getByUUID.and.callFake((uuid: string) =>
      beans.find((bean) => bean.config.uuid === uuid),
    );

    const result = build(envelope({ bean: { name: 'Ethiopia Guji' } }));

    expect(result.brew.bean).toBe('bean-a');
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('will not widen onto an archived bean either', () => {
    const beans = [
      entry(new Bean(), 'Ethiopia Guji Natural', 'bean-old'),
      entry(new Bean(), 'Alpha coffee', 'bean-a'),
    ];
    beans[0].finished = true;
    beanStorage.getAllEntries.and.returnValue(beans);
    beanStorage.getByUUID.and.callFake((uuid: string) =>
      beans.find((bean) => bean.config.uuid === uuid),
    );

    const result = build(envelope({ bean: { name: 'Ethiopia Guji' } }));

    expect(result.brew.bean).toBe('bean-a');
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('ignores a non-string bean name from an opaque decoded bean and falls back safely', () => {
    const result = build(
      envelope({ bean: { name: 42 } as unknown as IHandoffEnvelope['bean'] }),
    );

    expect(result.brew.bean).toBe('bean-1');
    expect(result.brew.note).toContain(
      'Bean not linked: no name supplied (missing name). Using "Any coffee".',
    );
    expect(beanStorage.add.calls.count()).toBe(0);
  });

  it('normalizes composed and decomposed characters when matching names', () => {
    beans = [entry(new Bean(), 'Café Juno', 'bean-cafe')];

    const result = build(envelope({ bean: { name: 'Cafe\u0301 Juno' } }));

    expect(result.brew.bean).toBe('bean-cafe');
    expect(result.brew.note).toBe('A completed brew');
  });

  it('leaves a missing mill unset, records the hint in the note, and does not create one', () => {
    mills = [];

    const result = build(envelope());

    expect(result.brew.mill).toBe('');
    expect(result.brew.note).toContain('Any grinder');
    expect(result.brew.note).toContain('Grinder not linked');
    expect(millStorage.add.calls.count()).toBe(0);
  });

  it('takes a merged grinder by its name to the grinder it went to, with its burrs', () => {
    const target = entry(new Mill(), 'DF64 Gen 2', 'mill-df64');
    target.burrs = [
      {
        config: { uuid: 'mill-df64', unix_timestamp: 1 },
        name: 'Original',
        archived: false,
      },
      {
        config: { uuid: 'mill-ssp', unix_timestamp: 1 },
        name: 'SSP',
        archived: false,
      },
    ] as Mill['burrs'];
    const merged = entry(new Mill(), 'Any grinder', 'mill-ssp');
    merged.finished = true;
    mills = [target, merged];

    const result = build(envelope());

    expect(result.brew.mill).toBe('mill-df64');
    expect(result.brew.mill_burr).toBe('mill-ssp');
    expect(result.brew.note).not.toContain('Grinder');
    expect(offers('mill', envelope())).toBeFalse();
  });

  it('prefers the merged grinder of that exact name over a longer active name', () => {
    // "Any grinder" was merged into "Any grinder Studio"; the widened model
    // search would find the target, but only with its built-in burrs.
    const target = entry(new Mill(), 'Any grinder Studio', 'mill-studio');
    target.burrs = [
      {
        config: { uuid: 'mill-studio', unix_timestamp: 1 },
        name: 'Original',
        archived: false,
      },
      {
        config: { uuid: 'mill-any', unix_timestamp: 1 },
        name: 'Any',
        archived: false,
        grind_scale: { kind: 'text' },
      },
    ] as Mill['burrs'];
    const merged = entry(new Mill(), 'Any grinder', 'mill-any');
    merged.finished = true;
    mills = [target, merged];

    const result = build(envelope());

    expect(result.brew.mill).toBe('mill-studio');
    expect(result.brew.mill_burr).toBe('mill-any');
    expect(result.brew.note).not.toContain('Grinder');
  });

  it('links a grinder the user named with the model, from a maker-only hint', () => {
    // The sending machine knows its maker and not its model; the user types
    // the model. Neither name is wrong, and before this the two never met.
    millStorage.getAllEntries.and.returnValue([
      entry(new Mill(), 'Any grinder Studio', 'mill-studio'),
    ]);

    const result = build(envelope());

    expect(result.brew.mill).toBe('mill-studio');
    expect(result.brew.note).toContain(
      'Grinder linked to "Any grinder Studio" from "Any grinder".',
    );
    expect(millStorage.add.calls.count()).toBe(0);
  });

  it('links a grinder named shorter than the hint', () => {
    // The other direction: once the sender can read its own model, the hint
    // is the longer of the two and the user's entry is the bare maker.
    millStorage.getAllEntries.and.returnValue([
      entry(new Mill(), 'Any', 'mill-short'),
    ]);

    const result = build(envelope());

    expect(result.brew.mill).toBe('mill-short');
    expect(result.brew.note).toContain(
      'Grinder linked to "Any" from "Any grinder".',
    );
  });

  it('refuses to guess between two grinders of the same make', () => {
    // A user with both is telling us the distinction matters to them.
    millStorage.getAllEntries.and.returnValue([
      entry(new Mill(), 'Any grinder Studio', 'mill-studio'),
      entry(new Mill(), 'Any grinder Original', 'mill-original'),
    ]);

    const result = build(envelope());

    expect(result.brew.mill).toBe('');
    expect(result.brew.note).toContain('Grinder not linked');
  });

  it('offers to create a missing mill when the grinder name matches nothing', async () => {
    mills = [];
    uiAlert.showConfirm.and.resolveTo('YES');

    expect(offers('mill', envelope())).toBeTrue();
    const result = await askAndTake(envelope());
    const created = mills.find((mill) => mill.config.uuid === result.brew.mill);

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_MILL_DESCRIPTION',
        'BREW_IMPORT_CREATE_MILL_TITLE',
        true,
        { name: 'Any grinder' },
      ],
    ]);
    expect(created?.name).toBe('Any grinder');
    expect(result.brew.mill).toBe('mill-created');
  });

  it('does not offer to create a mill when the grinder name matches exactly', async () => {
    mills = [entry(new Mill(), 'Any grinder', 'mill-existing')];

    await askAndTake(envelope());

    expect(offers('mill', envelope())).toBeFalse();
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(millStorage.addAndConfirm.calls.count()).toBe(0);
  });

  it('does not offer to create a mill when the grinder name matches by widening', async () => {
    mills = [entry(new Mill(), 'xBloom Studio', 'mill-studio')];
    const handoff = envelope({
      brew: { ...envelope().brew, grinderName: 'xBloom' },
    });

    await askAndTake(handoff);

    expect(offers('mill', handoff)).toBeFalse();
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(millStorage.addAndConfirm.calls.count()).toBe(0);
  });

  it('does not offer to create a mill when the grinder hint is ambiguous', async () => {
    mills = [
      entry(new Mill(), 'xBloom Studio', 'mill-studio'),
      entry(new Mill(), 'xBloom Original', 'mill-original'),
    ];
    const handoff = envelope({
      brew: { ...envelope().brew, grinderName: 'xBloom' },
    });

    await askAndTake(handoff);

    expect(offers('mill', handoff)).toBeFalse();
    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(millStorage.addAndConfirm.calls.count()).toBe(0);
  });

  it('keeps importing with an empty mill when mill creation is declined', async () => {
    mills = [];
    uiAlert.showConfirm.and.resolveTo('NO');

    const result = await askAndTake(envelope());

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_MILL_DESCRIPTION',
        'BREW_IMPORT_CREATE_MILL_TITLE',
        true,
        { name: 'Any grinder' },
      ],
    ]);
    expect(millStorage.addAndConfirm.calls.count()).toBe(0);
    expect(result.brew.mill).toBe('');
  });

  it('does not reach across a word boundary when widening a name', () => {
    // A substring search would take "Ode" to "Odessa". The longer name has to
    // carry on with a separator, not with more of the same word.
    millStorage.getAllEntries.and.returnValue([
      entry(new Mill(), 'Any grinderr', 'mill-other'),
    ]);

    const result = build(envelope());

    expect(result.brew.mill).toBe('');
    expect(result.brew.note).toContain('Grinder not linked');
  });

  it('widens a bean name the same way, before falling back', () => {
    const widened = [entry(new Bean(), 'Any coffee Natural', 'bean-natural')];
    beanStorage.getAllEntries.and.returnValue(widened);
    beanStorage.getByUUID.and.callFake((uuid: string) =>
      widened.find((bean) => bean.config.uuid === uuid),
    );

    const result = build(envelope({ bean: { name: 'Any coffee' } }));

    expect(result.brew.bean).toBe('bean-natural');
    expect(result.brew.note).toContain(
      'Bean linked to "Any coffee Natural" from "Any coffee".',
    );
  });

  it('falls back instead of guessing when widened bean matching is ambiguous', () => {
    beans = [
      entry(new Bean(), 'Pod coffee Washed', 'bean-washed'),
      entry(new Bean(), 'Pod coffee Natural', 'bean-natural'),
    ];

    const result = build(envelope({ bean: { name: 'Pod coffee' } }));

    expect(result.brew.bean).toBe('bean-natural');
    expect(result.brew.note).toContain(
      'Bean not linked: "Pod coffee" (multiple matches). Using "Pod coffee Natural".',
    );
  });

  it('falls back to the first active preparation for a missing preparation and does not create one', () => {
    preparations = [
      entry(new Preparation(), 'V60', 'preparation-v60'),
      entry(new Preparation(), 'Aeropress', 'preparation-aero'),
    ];

    const result = build(envelope());

    expect(result.brew.method_of_preparation).toBe('preparation-aero');
    expect(result.brew.note).toContain(
      'Preparation not linked: "Any brewer" (no match). Using "Aeropress".',
    );
    expect(preparationStorage.add.calls.count()).toBe(0);
  });

  it('links a preparation by type before considering the handoff label', () => {
    const fallback = entry(
      new Preparation(),
      'xBloom sender label',
      'preparation-by-name',
    );
    fallback.type = PREPARATION_TYPES.V60;
    const renamedXBloom = entry(
      new Preparation(),
      'Kitchen machine',
      'preparation-xbloom',
    );
    renamedXBloom.type = PREPARATION_TYPES.XBLOOM;
    preparations = [fallback, renamedXBloom];

    const result = build(
      envelope({
        brew: {
          ...envelope().brew,
          preparationMethod: 'xBloom sender label',
          preparationType: PREPARATION_TYPES.XBLOOM,
        },
      }),
    );

    expect(result.brew.method_of_preparation).toBe('preparation-xbloom');
    expect(result.brew.note).toBe('A completed brew');
  });

  it('narrows duplicate preparation types by the handoff label', () => {
    const studio = entry(
      new Preparation(),
      'xBloom Studio',
      'preparation-studio',
    );
    studio.type = PREPARATION_TYPES.XBLOOM;
    const renamed = entry(new Preparation(), 'Kitchen', 'preparation-kitchen');
    renamed.type = PREPARATION_TYPES.XBLOOM;
    preparations = [renamed, studio];

    const result = build(
      envelope({
        brew: {
          ...envelope().brew,
          preparationMethod: 'xBloom Studio',
          preparationType: PREPARATION_TYPES.XBLOOM,
        },
      }),
    );

    expect(result.brew.method_of_preparation).toBe('preparation-studio');
  });

  it('ignores an unknown preparation type and keeps matching by name', () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
      entry(new Preparation(), 'Any brewer', 'preparation-by-name'),
    ];

    const result = build(
      envelope({
        brew: {
          ...envelope().brew,
          preparationType: 'FUTURE_BREWER',
        },
      }),
    );

    expect(result.brew.method_of_preparation).toBe('preparation-by-name');
    expect(result.brew.note).toBe('A completed brew');
  });

  it('matches by name exactly as before when no preparation type is present', () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
      entry(new Preparation(), 'Any brewer', 'preparation-by-name'),
    ];

    const result = build(envelope());

    expect(result.brew.method_of_preparation).toBe('preparation-by-name');
    expect(result.brew.note).toBe('A completed brew');
  });

  it('keeps importing by name when preparation creation is declined', async () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
      entry(new Preparation(), 'xBloom Studio', 'preparation-by-name'),
    ];
    uiAlert.showConfirm.and.resolveTo('NO');
    const handoff = envelope({
      brew: {
        ...envelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });

    const result = await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
      [
        'BREW_IMPORT_CREATE_PREPARATION_DESCRIPTION',
        'BREW_IMPORT_CREATE_PREPARATION_TITLE',
        true,
        { name: 'xBloom Studio' },
      ],
    ]);
    expect(preparationStorage.addAndConfirm.calls.count()).toBe(0);
    expect(result.brew.method_of_preparation).toBe('preparation-by-name');
  });

  it('creates a missing typed preparation and links the imported brew to it', async () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];
    uiAlert.showConfirm.and.resolveTo('YES');
    const handoff = envelope({
      brew: {
        ...envelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });

    const result = await askAndTake(handoff);
    const created = preparations.find(
      (preparation) =>
        preparation.config.uuid === result.brew.method_of_preparation,
    );

    expect(created.name).toBe('xBloom Studio');
    expect(created.type).toBe(PREPARATION_TYPES.XBLOOM);
    expect(result.brew.method_of_preparation).toBe('preparation-created');
    expect(preparationStorage.add.calls.count()).toBe(0);
  });

  it('does not create a typed preparation with a whitespace-only name and still imports', async () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];
    uiAlert.showConfirm.and.resolveTo('YES');
    const handoff = envelope({
      brew: {
        ...envelope().brew,
        preparationMethod: '   ',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });

    const result = await askAndTake(handoff);

    expect(uiAlert.showConfirm.calls.count()).toBe(0);
    expect(preparationStorage.addAndConfirm.calls.count()).toBe(0);
    expect(result.brew.method_of_preparation).toBe('preparation-fallback');
  });

  it('does not clean up after a handoff preparation whose save did not persist before later type matching can see it', async () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];
    uiAlert.showConfirm.and.resolveTo('YES');
    preparationStorage.addAndConfirm.and.callFake(
      (
        preparation: Preparation,
      ): Promise<{ entry: Preparation; saved: boolean }> => {
        preparation.config.uuid = 'preparation-created';
        return Promise.resolve({ entry: preparation, saved: false });
      },
    );
    const handoff = envelope({
      brew: {
        ...envelope().brew,
        preparationMethod: 'xBloom Studio',
        preparationType: PREPARATION_TYPES.XBLOOM,
      },
    });

    expect((await askAndTake(handoff)).outcome).toBe('failed');
    expect(uiLog.error.calls.allArgs()).toEqual([
      [
        'Import brews from handoff link failed: Handoff preparation creation failed: preparation-created',
      ],
    ]);
    const result = build(handoff);

    expect(preparationStorage.addAndConfirm.calls.count()).toBe(1);
    expect(preparationStorage.removeByUUID.calls.count()).toBe(0);
    expect(preparations.map((preparation) => preparation.config.uuid)).toEqual([
      'preparation-fallback',
    ]);
    expect(result.brew.method_of_preparation).toBe('preparation-fallback');
    expect(result.brew.note).toBe(
      'A completed brew\n\nPreparation not linked: "xBloom Studio" (no match). Using "Fallback brewer".',
    );
    expect(preparationStorage.add.calls.count()).toBe(0);
    expect(brewStorage.addAndConfirm.calls.count()).toBe(0);
    expect(brewStorage.update.calls.count()).toBe(0);
  });

  it('names no preparation as left behind when its save fails', async () => {
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];
    uiAlert.showConfirm.and.resolveTo('YES');
    preparationStorage.addAndConfirm.and.callFake(
      (
        preparation: Preparation,
      ): Promise<{ entry: Preparation; saved: boolean }> => {
        preparation.config.uuid = 'preparation-created';
        return Promise.resolve({ entry: preparation, saved: false });
      },
    );

    const { outcome, left } = await askAndTake(
      envelope({
        brew: {
          ...envelope().brew,
          preparationMethod: 'xBloom Studio',
          preparationType: PREPARATION_TYPES.XBLOOM,
        },
      }),
    );

    expect(outcome).toBe('failed');
    expect(left).toEqual([]);
  });

  it('does not persist an unmatched imported brew with empty bean or preparation UUIDs', () => {
    beans = [entry(new Bean(), 'Fallback bean', 'bean-fallback')];
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];

    const result = build(
      envelope({
        bean: { name: 'Unknown coffee' },
        brew: { ...envelope().brew, preparationMethod: 'Unknown brewer' },
      }),
    );

    expect(result.brew.bean).toBe('bean-fallback');
    expect(result.brew.method_of_preparation).toBe('preparation-fallback');
  });

  it('loads an unmatched imported brew through host accessors without throwing', () => {
    beans = [entry(new Bean(), 'Fallback bean', 'bean-fallback')];
    preparations = [
      entry(new Preparation(), 'Fallback brewer', 'preparation-fallback'),
    ];

    const brew = build(
      envelope({
        bean: { name: 'Unknown coffee' },
        brew: { ...envelope().brew, preparationMethod: 'Unknown brewer' },
      }),
    ).brew;

    expect(() => brew.getBean()).not.toThrow();
    expect(() => brew.getPreparation()).not.toThrow();
    expect(brew.getBean().config.uuid).toBe('bean-fallback');
    expect(brew.getPreparation().config.uuid).toBe('preparation-fallback');
  });

  it('does not guess when a bean name match is ambiguous', () => {
    beans = [
      entry(new Bean(), ' Any Coffee ', 'bean-1'),
      entry(new Bean(), 'any coffee', 'bean-2'),
      entry(new Bean(), 'Fallback coffee', 'bean-fallback'),
    ];

    const result = build(envelope());

    expect(result.brew.bean).toBe('bean-1');
    expect(result.brew.note).toContain('Bean not linked');
    expect(result.brew.note).toContain('multiple matches');
    expect(result.brew.note).toContain('Using " Any Coffee "');
  });

  it('imports a complete brew without a flow trace', () => {
    const result = build(envelope({ flow: undefined }));

    expect(result.brew.brew_quantity).toBe(300);
    expect(result.brewFlow.customMetrics.targetTemperature.length).toBe(2);
    expect(result.brewFlow.weight).toEqual([]);
  });

  it('does not create empty axes when metrics are absent', () => {
    const result = build(envelope({ metrics: undefined }));

    expect(result.brewFlow.customAxes).toEqual([]);
    expect(result.brewFlow.customMetrics).toEqual({});
  });

  it('keeps an empty note empty when no match hints are appended', () => {
    const result = build(envelope({ brew: { ...envelope().brew, note: '' } }));

    expect(result.brew.note).toBe('');
  });

  it('persists imported provenance, timestamp, and flow path through save and load', async () => {
    const result = await importBrew(envelope());

    const { uuid } = result.brew.config;
    const loaded = brewStorage.getEntryByUUID(uuid);

    expect(loaded.config.unix_timestamp).toBe(1789907696);
    expect(loaded.flow_profile).toBe(`brews/${uuid}_flow_profile.json`);
    expect(loaded.customInformation.imported).toEqual(envelope().imported);
    expect(result.brew.flow_profile).toBe(loaded.flow_profile);
    expect(result.flowProfileLost).toBeFalse();
    expect(fileHelper.replaceInternalFileFromText.calls.allArgs()).toEqual([
      [JSON.stringify(result.brewFlow), loaded.flow_profile],
    ]);
  });

  it('stores the brew once, after its graph, as every save writes all brews', async () => {
    await importBrew(envelope());

    expect(brewStorage.addAndConfirm).toHaveBeenCalledTimes(1);
    expect(brewStorage.update).not.toHaveBeenCalled();
    expect(fileHelper.replaceInternalFileFromText).toHaveBeenCalledBefore(
      brewStorage.addAndConfirm,
    );
  });

  it('gives each brew of several a uuid and a graph of its own', async () => {
    const first = await importBrew(envelope());
    const second = await importBrew(envelope());

    expect(first.brew.config.uuid).not.toBe(second.brew.config.uuid);
    expect(first.brew.flow_profile).not.toBe(second.brew.flow_profile);
  });

  it('does not write or assign a flow profile when neither flow nor metrics contain content', async () => {
    const result = await importBrew(
      envelope({ flow: undefined, metrics: undefined }),
    );

    const loaded = brewStorage.getEntryByUUID(result.brew.config.uuid);

    expect(result.brew.flow_profile).toBe('');
    expect(result.flowProfileLost).toBeFalse();
    expect(loaded.flow_profile).toBe('');
    expect(fileHelper.replaceInternalFileFromText.calls.count()).toBe(0);
  });

  it('names no graph in the browser, which has no files, and tells of no loss', async () => {
    capacitor = false;

    const result = await importBrew(envelope());

    expect(result.brew.flow_profile).toBe('');
    expect(result.flowProfileLost).toBeFalse();
    expect(fileHelper.replaceInternalFileFromText.calls.count()).toBe(0);
  });

  it('still imports the figures when the graph cannot be written, and tells and logs that it is lost', async () => {
    const full = new Error('disk full');
    fileHelper.replaceInternalFileFromText.and.rejectWith(full);

    const result = await importBrew(envelope());

    const loaded = brewStorage.getEntryByUUID(result.brew.config.uuid);
    expect(result.flowProfileLost).toBeTrue();
    expect(result.brew.flow_profile).toBe('');
    expect(loaded.flow_profile).toBe('');
    expect(loaded.config.unix_timestamp).toBe(1789907696);
    expect(loaded.customInformation.imported).toEqual(envelope().imported);
    expect(uiLog.error.calls.allArgs()).toEqual([
      [`Import brew - graph of ${result.brew.config.uuid} not written`, full],
    ]);
  });

  it('rejects and leaves neither brew nor graph behind when the brew could not be stored', async () => {
    brewStorage.failAdd = true;

    await expectAsync(importBrew(envelope())).toBeRejectedWithError(
      /^Imported brew not stored: [0-9a-f-]{36}$/,
    );

    const [, path] = fileHelper.replaceInternalFileFromText.calls.argsFor(0);
    expect(fileHelper.deleteInternalFile.calls.allArgs()).toEqual([[path]]);
    expect(brewStorage.count()).toBe(0);
  });

  it('keeps the failure of the import when the graph cannot be deleted either', async () => {
    brewStorage.failAdd = true;
    fileHelper.deleteInternalFile.and.rejectWith(new Error('delete failed'));

    await expectAsync(importBrew(envelope())).toBeRejectedWithError(
      /^Imported brew not stored/,
    );
  });

  it('deletes no graph of a brew that had none when it could not be stored', async () => {
    brewStorage.failAdd = true;

    await expectAsync(
      importBrew(envelope({ flow: undefined, metrics: undefined })),
    ).toBeRejected();

    expect(fileHelper.deleteInternalFile.calls.count()).toBe(0);
  });

  it('rejects without persisting when no bean or preparation fallback exists', async () => {
    beans = [];
    preparations = [];

    await expectAsync(importBrew(envelope())).toBeRejectedWithError(
      'Bean not linked: no available Bean.',
    );

    expect(brewStorage.addAndConfirm.calls.count()).toBe(0);
    expect(brewStorage.update.calls.count()).toBe(0);
    expect(fileHelper.replaceInternalFileFromText.calls.count()).toBe(0);
  });

  it('loads existing brews without imported provenance from storage', () => {
    const legacy = new Brew();
    legacy.config.uuid = 'legacy-brew';
    legacy.customInformation = { visualizer_id: '' };
    brewStorage.seed(legacy);

    const loaded = brewStorage.getEntryByUUID('legacy-brew');

    expect(loaded.customInformation.imported).toBeUndefined();
  });

  it('handles a decoder-produced null-prototype bean object', async () => {
    const decoded = await decodeHandoffPayload(
      await encodeEnvelopeForDecoder(envelope()),
    );

    expect(decoded.bean).toEqual({ name: 'Any coffee' });

    const result = build(decoded);

    expect(result.brew.bean).toBe('bean-1');
  });
});

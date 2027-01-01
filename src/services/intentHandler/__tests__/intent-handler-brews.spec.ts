import { TestBed } from '@angular/core/testing';

import { ModalController, Platform } from '@ionic/angular';

import { TranslateService } from '@ngx-translate/core';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import IntentHandlerTracking from '../../../data/tracking/intentHandlerTracking';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type { IHandoffEnvelope } from '../../../interfaces/brew/IHandoff';
import { handoffProblem } from '../../../stores/brews/brew-handoff-rules';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { CoffeeBluetoothDevicesService } from '../../coffeeBluetoothDevices/coffee-bluetooth-devices.service';
import { QuickActionService } from '../../quickAction/quick-action.service';
import { ServerCommunicationService } from '../../serverCommunication/server-communication.service';
import { UIAlert } from '../../uiAlert';
import { UIAnalytics } from '../../uiAnalytics';
import { UIBeanHelper } from '../../uiBeanHelper';
import { UIBeanStorage } from '../../uiBeanStorage';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UIFileHelper } from '../../uiFileHelper';
import { UIHelper } from '../../uiHelper';
import { UILog } from '../../uiLog';
import { UIMillStorage } from '../../uiMillStorage';
import { UIPreparationStorage } from '../../uiPreparationStorage';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { VisualizerService } from '../../visualizerService/visualizer-service.service';
import { decodeHandoffBatchPayload } from '../brew-handoff.decoder';
import { IntentHandlerService } from '../intent-handler.service';

async function gzipBase64Url(value: unknown): Promise<string> {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const stream = new Blob([bytes as BlobPart])
    .stream()
    .pipeThrough(new CompressionStream('gzip'));
  const gzipped = new Uint8Array(await new Response(stream).arrayBuffer());
  let binary = '';
  gzipped.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function handoffUrl(payload: string): string {
  const chunks = payload.match(/.{1,400}/g) ?? [''];
  const params = [`len=${payload.length}`];
  chunks.forEach((chunk, index) => {
    params.push(`shareBrew${index}=${chunk}`);
  });
  return `beanconqueror://ADD_BREW?${params.join('&')}`;
}

function batchHandoffUrl(payload: string): string {
  return handoffUrl(payload).replace(
    'beanconqueror://ADD_BREW?',
    'beanconqueror://ADD_BREWS?',
  );
}

function validEnvelope(
  overrides: Partial<IHandoffEnvelope> = {},
): IHandoffEnvelope {
  return {
    v: 1,
    app: { name: 'Sender', version: '1.0' },
    brew: {
      date: '2026-09-20T12:00:00.000Z',
      doseIn: { value: 18, unit: 'g' },
      waterIn: { value: 300, unit: 'ml' },
      beverageOut: { value: 240, unit: 'g' },
      brewTime: 210,
      temperature: 93,
      ratio: 16.7,
      grindSize: '42',
      grinderRpm: 60,
      grinderName: 'Any grinder',
      preparationMethod: 'Any brewer',
      bloomTime: 35,
      firstDripTime: 12,
      note: 'A completed brew',
    },
    bean: { name: 'Any coffee' },
    flow: {
      fidelity: 'full',
      t: [0, 1000, 1000],
      waterDispensed: [0, 125, 125],
      weight: [0, 50, 75],
      temperature: [91, 92, 93],
    },
    metrics: [
      {
        key: 'targetTemperature',
        name: 'Target temp',
        unit: '°C',
        kind: 'target',
        t: [0, 200000],
        v: [93, 93],
      },
    ],
    imported: {
      source: 'any-sender',
      sourceName: 'Any Sender',
      sourceUrl: 'https://example.com/brew/1',
      device: 'Any brewer',
      schema: 1,
      params: { recipe: 'abc123' },
    },
    ...overrides,
  };
}

const ALERTS = [
  'showLoadingSpinner',
  'hideLoadingSpinner',
  'setLoadingProgress',
  'showMessage',
  'showConfirm',
  'isLoadingSpinnerShown',
  'presentCustomPopover',
] as const;
const FAILED = ['BREW_IMPORT_FAILED', 'ERROR_OCCURED', undefined, true];

interface Named {
  name: string;
  config: { uuid: string };
}

/** Links with brews of another app, from the link to what is stored. */
describe('IntentHandlerService, brews of another app', () => {
  let db: MemoryDatabase;
  let service: IntentHandlerService;
  let beans: UIBeanStorage;
  let preparations: UIPreparationStorage;
  let mills: UIMillStorage;
  let uiAlert: Record<(typeof ALERTS)[number], jasmine.Spy>;
  let uiLog: jasmine.SpyObj<UILog>;
  let trackEvent: jasmine.Spy;
  let translate: jasmine.SpyObj<TranslateService>;
  let files: jasmine.SpyObj<UIFileHelper>;
  /** Notes of brews and names of entries that cannot be stored. */
  let unstorable: Set<string>;

  beforeEach(async () => {
    db = new MemoryDatabase();
    unstorable = new Set();
    uiAlert = jasmine.createSpyObj('UIAlert', ALERTS);
    uiAlert.showLoadingSpinner.and.resolveTo();
    uiAlert.hideLoadingSpinner.and.resolveTo();
    uiAlert.showMessage.and.resolveTo();
    uiAlert.showConfirm.and.resolveTo('YES');
    uiLog = jasmine.createSpyObj<UILog>('UILog', ['log', 'error']);
    trackEvent = jasmine.createSpy('trackEvent');
    translate = jasmine.createSpyObj<TranslateService>('TranslateService', [
      'instant',
      'getCurrentLang',
    ]);
    translate.getCurrentLang.and.returnValue('en');
    translate.instant.and.callFake(
      (key: string, params?: Record<string, unknown>) => {
        if (key === 'BREW_IMPORT_BATCH_PROGRESS') {
          const { current, total } = params as Record<string, string>;
          return `Importing ${current} of ${total}`;
        }
        return params ? `${key} ${JSON.stringify(params)}` : key;
      },
    );
    files = jasmine.createSpyObj<UIFileHelper>('UIFileHelper', [
      'replaceInternalFileFromText',
      'deleteInternalFile',
    ]);
    files.replaceInternalFileFromText.and.resolveTo();
    files.deleteInternalFile.and.resolveTo();
    const unused = [
      ServerCommunicationService,
      UIBeanHelper,
      VisualizerService,
      ModalController,
      CoffeeBluetoothDevicesService,
      QuickActionService,
    ].map((provide) => ({ provide, useValue: {} }));

    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        ...unused,
        { provide: UIAlert, useValue: uiAlert },
        { provide: UILog, useValue: uiLog },
        { provide: UIAnalytics, useValue: { trackEvent } },
        { provide: TranslateService, useValue: translate },
        { provide: UIFileHelper, useValue: files },
        {
          provide: UIHelper,
          useValue: { isBeanconqurorAppReady: () => Promise.resolve() },
        },
        {
          provide: Platform,
          useValue: { is: (name: string) => name === 'capacitor' },
        },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
    beans = TestBed.inject(UIBeanStorage);
    preparations = TestBed.inject(UIPreparationStorage);
    mills = TestBed.inject(UIMillStorage);
    const brews = TestBed.inject(UIBrewStorage);
    for (const storage of [beans, preparations, mills, brews]) {
      await storage.initializeStorage();
      const add: typeof storage.addAndConfirm =
        storage.addAndConfirm.bind(storage);
      spyOn(storage, 'addAndConfirm').and.callFake(
        async (entry: Named & { note: string }, options) => {
          if (!unstorable.has(entry.name ?? entry.note.split('\n')[0])) {
            return add(entry, options);
          }
          db.failingWrites.add(storage.DB_PATH);
          const refused = await add(entry, options);
          db.failingWrites.delete(storage.DB_PATH);
          return refused;
        },
      );
    }
    await beans.add(Object.assign(new Bean(), { name: 'Any coffee' }));
    await preparations.add(
      Object.assign(new Preparation(), {
        name: 'Any brewer',
        type: PREPARATION_TYPES.AEROPRESS,
      }),
    );
    db.set.calls.reset();
    service = TestBed.inject(IntentHandlerService);
  });

  const names = (key: 'BEANS' | 'PREPARATION' | 'MILL') =>
    db.entries<Named>(key).map(({ name }) => name);

  /** The stored brews with the names of what they belong to. */
  function stored() {
    const nameOf = (key: string, uuid: string) =>
      uuid === '' ? '' : db.entry<Named>(key, uuid)?.name;
    return db.entries<Brew>('BREWS').map((brew) => ({
      note: brew.note,
      bean: nameOf('BEANS', brew.bean),
      preparation: nameOf('PREPARATION', brew.method_of_preparation),
      mill: nameOf('MILL', brew.mill),
    }));
  }

  const brewed = (
    note: string,
    brew: Partial<IHandoffEnvelope['brew']> = {},
    bean: IHandoffEnvelope['bean'] = { name: 'Any coffee' },
  ) =>
    validEnvelope({
      bean,
      brew: {
        ...validEnvelope().brew,
        grinderName: undefined,
        ...brew,
        note,
      },
    });

  const ofBean = (name: string, note: string) =>
    brewed(note, {}, { name, origin: 'Ethiopia' });

  const byMethod = (
    preparationMethod: string,
    preparationType: PREPARATION_TYPES,
    note: string,
  ) => brewed(note, { preparationMethod, preparationType });

  const withGrinder = (grinderName: string, note: string) =>
    brewed(note, { grinderName });

  const linkOf = async (envelope: IHandoffEnvelope) =>
    handoffUrl(await gzipBase64Url(envelope));
  const openOne = async (envelope: IHandoffEnvelope) =>
    service.handleDeepLink(await linkOf(envelope));
  const openSeveral = async (...brews: IHandoffEnvelope[]) =>
    service.handleDeepLink(
      batchHandoffUrl(await gzipBase64Url({ v: 1, brews })),
    );

  const archive = async (storage: UIBeanStorage | UIPreparationStorage) => {
    const [entry] = storage.getAllEntries();
    entry.finished = true;
    await storage.update(entry);
    db.set.calls.reset();
  };

  const messages = (): readonly unknown[] =>
    uiAlert.showMessage.calls.allArgs();
  const errors = () => uiLog.error.calls.allArgs().map(([text]) => text);
  const resultOf = (imported: number, count: number) => [
    `BREW_IMPORT_BATCH_RESULT_${count === 1 ? 'ONE' : 'OTHER'} ${JSON.stringify({ imported, count })}`,
    undefined,
    undefined,
    false,
  ];
  const expectNothingToImportTo = () => {
    expect(stored()).toEqual([]);
    expect(uiAlert.showLoadingSpinner).not.toHaveBeenCalled();
    expect(uiAlert.presentCustomPopover).toHaveBeenCalledOnceWith(
      'CANT_IMPORT_BREW_TITLE',
      'CANT_IMPORT_BREW_DESCRIPTION',
      'UNDERSTOOD',
    );
    expect(messages()).toEqual([]);
  };

  describe('one brew', () => {
    it('imports it when the user has no mill', async () => {
      await openOne(brewed('One'));

      expect(stored()).toEqual([
        {
          note: 'One',
          bean: 'Any coffee',
          preparation: 'Any brewer',
          mill: '',
        },
      ]);
      expect(messages()).toEqual([
        ['BREW_IMPORT_SUCCESSFUL', undefined, undefined, true],
      ]);
      expect(trackEvent).toHaveBeenCalledOnceWith(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREW,
      );
    });

    it('logs its link by the length only', async () => {
      const url = await linkOf(brewed('One'));

      await service.handleDeepLink(url);

      const logged = uiLog.log.calls.allArgs().map(([text]) => text);
      expect(logged).toContain(`Handle deeplink: brew (${url.length} chars)`);
      expect(logged.join()).not.toContain(url);
    });

    it('takes a link with a trailing slash before the query', async () => {
      const url = await linkOf(brewed('One'));

      await service.handleDeepLink(url.replace('?', '/?'));

      expect(stored().length).toBe(1);
    });

    it('says that its graph was lost instead of plain success', async () => {
      files.replaceInternalFileFromText.and.rejectWith(new Error('disk full'));

      await openOne(brewed('One'));

      expect(stored().length).toBe(1);
      expect(messages()).toEqual([
        ['BREW_GRAPH_NOT_SAVED', 'CARE', undefined, true],
      ]);
    });

    it('tells what is missing when there is no bean and none is created', async () => {
      await beans.removeByUUID(db.uuids('BEANS')[0]);

      await openOne(brewed('One'));

      expectNothingToImportTo();
    });

    it('tells what is missing when all beans are archived', async () => {
      await archive(beans);

      await openOne(brewed('One'));

      expectNothingToImportTo();
    });

    it('tells what is missing without a method, and creates neither bean nor grinder for it', async () => {
      await archive(preparations);

      await openOne({
        ...withGrinder('New grinder', 'One'),
        bean: { name: 'New coffee', origin: 'Ethiopia' },
      });

      expect(uiAlert.showConfirm).toHaveBeenCalledTimes(2);
      expectNothingToImportTo();
      expect(db.written()).toEqual([]);
    });

    it('takes an empty library when the bean is created with it', async () => {
      await beans.removeByUUID(db.uuids('BEANS')[0]);

      await openOne(ofBean('New coffee', 'One'));

      expect(stored()).toEqual([
        {
          note: 'One',
          bean: 'New coffee',
          preparation: 'Any brewer',
          mill: '',
        },
      ]);
    });

    it('creates nothing as long as a question is open', async () => {
      const written: string[][] = [];
      uiAlert.showConfirm.and.callFake(() => {
        written.push(db.written());
        return Promise.resolve('YES');
      });

      await openOne(
        brewed(
          'One',
          {
            grinderName: 'New grinder',
            preparationMethod: 'xBloom Studio',
            preparationType: PREPARATION_TYPES.XBLOOM,
          },
          { name: 'New coffee', origin: 'Ethiopia' },
        ),
      );

      expect(
        uiAlert.showConfirm.calls.allArgs().map(([text]) => String(text)),
      ).toEqual([
        'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
        'BREW_IMPORT_CREATE_PREPARATION_DESCRIPTION',
        'BREW_IMPORT_CREATE_MILL_DESCRIPTION',
      ]);
      expect(written).toEqual([[], [], []]);
      expect(stored()).toEqual([
        {
          note: 'One',
          bean: 'New coffee',
          preparation: 'xBloom Studio',
          mill: 'New grinder',
        },
      ]);
    });

    it('goes to the bean that came while a later question was open', async () => {
      uiAlert.showConfirm.and.callFake(async (text) => {
        if (text === 'BREW_IMPORT_CREATE_MILL_DESCRIPTION') {
          await beans.add(Object.assign(new Bean(), { name: 'New coffee' }));
        }
        return 'YES';
      });

      await openOne({
        ...withGrinder('New grinder', 'One'),
        bean: { name: 'New coffee', origin: 'Ethiopia' },
      });

      expect(names('BEANS')).toEqual(['Any coffee', 'New coffee']);
      expect(stored()[0]).toEqual({
        note: 'One',
        bean: 'New coffee',
        preparation: 'Any brewer',
        mill: 'New grinder',
      });
    });

    it('leaves nothing behind when it cannot be stored', async () => {
      unstorable.add('One');

      await openOne(
        brewed(
          'One',
          {
            grinderName: 'New grinder',
            preparationMethod: 'xBloom Studio',
            preparationType: PREPARATION_TYPES.XBLOOM,
          },
          { name: 'New coffee', origin: 'Ethiopia' },
        ),
      );

      expect(stored()).toEqual([]);
      expect(names('BEANS')).toEqual(['Any coffee']);
      expect(names('PREPARATION')).toEqual(['Any brewer']);
      expect(names('MILL')).toEqual([]);
      expect(uiAlert.hideLoadingSpinner).toHaveBeenCalled();
      expect(messages()).toEqual([FAILED]);
    });

    it('does not touch the bean there was when it cannot be stored', async () => {
      unstorable.add('One');

      await openOne(ofBean('Any coffee', 'One'));

      expect(db.writes('BEANS')).toBe(0);
      expect(messages()).toEqual([FAILED]);
    });

    it('logs a created bean that could not be taken back, and tells of the brew', async () => {
      unstorable.add('One');
      spyOn(beans, 'removeByUUID').and.resolveTo(false);

      await openOne(ofBean('New coffee', 'One'));

      expect(errors()).toContain(
        `Import brew from handoff link failed to roll back bean: ${db.uuids('BEANS')[1]}`,
      );
      expect(messages()).toEqual([FAILED]);
    });

    it('does not go to a bean that another link created and takes back', async () => {
      unstorable.add('Fails');

      await Promise.all([
        openOne(ofBean('New coffee', 'Fails')),
        openOne(ofBean('New coffee', 'One')),
      ]);

      const [{ note, bean }, ...others] = stored();
      expect(others).toEqual([]);
      expect(note).toMatch(/^One/);
      expect(names('BEANS')).toContain(bean);
    });
  });

  describe('several brews', () => {
    it('imports every one and asks once for their new beans', async () => {
      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
        [
          'BREW_IMPORT_CREATE_BEANS_DESCRIPTION_OTHER {"count":2}',
          'BREW_IMPORT_CREATE_BEANS_TITLE_OTHER {"count":2}',
          false,
        ],
      ]);
      expect(stored().map(({ note, bean }) => [note, bean])).toEqual([
        ['One', 'First coffee'],
        ['Two', 'Second coffee'],
      ]);
      expect(uiAlert.showLoadingSpinner.calls.allArgs()).toEqual([
        ['WAIT.BREW'],
      ]);
      // The one that is on its way is not done yet.
      const figure = (number: string) => ({ number, unit: '' });
      expect(uiAlert.setLoadingProgress.calls.allArgs()).toEqual([
        [['Importing ', figure('1'), ' of ', figure('2')], 0, 2],
        [['Importing ', figure('2'), ' of ', figure('2')], 1, 2],
      ]);
      expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(messages()).toEqual([resultOf(2, 2)]);
      expect(names('BEANS')).toEqual([
        'Any coffee',
        'First coffee',
        'Second coffee',
      ]);
    });

    it('counts as several even with one brew', async () => {
      await openSeveral(brewed('One'));

      expect(trackEvent).toHaveBeenCalledOnceWith(
        IntentHandlerTracking.TITLE,
        IntentHandlerTracking.ACTIONS.ADD_HANDOFF_BREWS,
      );
      expect(messages()).toEqual([resultOf(1, 1)]);
    });

    it('takes a link with a trailing slash before the query', async () => {
      const payload = await gzipBase64Url({ v: 1, brews: [brewed('One')] });

      await service.handleDeepLink(batchHandoffUrl(payload).replace('?', '/?'));

      expect(stored().length).toBe(1);
    });

    it('knows more than 50 brews and what inflates too far as too much', async () => {
      const brews = Array.from({ length: 51 }, () => validEnvelope());
      const problemOf = async (batch: unknown) =>
        handoffProblem(
          await decodeHandoffBatchPayload(await gzipBase64Url(batch)).catch(
            (error: unknown) => error,
          ),
        );

      expect(await problemOf({ v: 1, brews })).toBe('tooMuch');
      expect(await problemOf({ v: 1, brews: 'x'.repeat(5_000_000) })).toBe(
        'tooMuch',
      );
      expect(await problemOf({ v: 2, brews })).toBe('unreadable');
    });

    it('tells of a link that inflates too far, and only of that, that it is too large', async () => {
      const messageFor = async (batch: unknown) => {
        uiAlert.showMessage.calls.reset();
        await service.handleDeepLink(
          batchHandoffUrl(await gzipBase64Url(batch)),
        );
        return String(uiAlert.showMessage.calls.mostRecent().args[0]);
      };

      expect(await messageFor({ v: 1, brews: 'x'.repeat(5_000_000) })).toBe(
        'BREW_IMPORT_TOO_LARGE',
      );
      expect(
        await messageFor({
          v: 1,
          brews: Array.from({ length: 51 }, () => validEnvelope()),
        }),
      ).toBe('BREW_IMPORT_FAILED');
    });

    it('asks to create the beans in the plural form of the language', async () => {
      translate.getCurrentLang.and.returnValue('ru');

      await openSeveral(
        ...[1, 2, 3, 4, 5].map((at) => ofBean(`Coffee ${at}`, `${at}`)),
      );

      const asked = translate.instant.calls.allArgs();
      expect(asked).toContain([
        'BREW_IMPORT_CREATE_BEANS_TITLE_MANY',
        { count: 5 },
      ]);
      expect(asked).toContain([
        'BREW_IMPORT_BATCH_RESULT_MANY',
        { imported: 5, count: 5 },
      ]);
    });

    it('creates a bean whose name only goes on from that of another', async () => {
      await openSeveral(ofBean('Any coffee Natural', 'One'));

      expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
        [
          'BREW_IMPORT_CREATE_BEAN_DESCRIPTION',
          'BREW_IMPORT_CREATE_BEAN_TITLE',
          true,
          { name: 'Any coffee Natural' },
        ],
      ]);
      expect(stored()[0].bean).toBe('Any coffee Natural');
    });

    it('creates it among several new beans as well', async () => {
      await openSeveral(
        ofBean('Any coffee Natural', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      expect(stored().map(({ note, bean }) => [note, bean])).toEqual([
        ['One', 'Any coffee Natural'],
        ['Two', 'Second coffee'],
      ]);
    });

    it('takes such a brew to the shorter name when creating is declined', async () => {
      uiAlert.showConfirm.and.resolveTo('NO');

      await openSeveral(ofBean('Any coffee Natural', 'One'));

      expect(db.writes('BEANS')).toBe(0);
      expect(stored()[0].bean).toBe('Any coffee');
      expect(stored()[0].note).toBe(
        'One\n\nBean linked to "Any coffee" from "Any coffee Natural".',
      );
    });

    it('does not ask for a bean that is there', async () => {
      await openSeveral(ofBean('Any coffee', 'One'));

      expect(uiAlert.showConfirm).not.toHaveBeenCalled();
      expect(db.writes('BEANS')).toBe(0);
      expect(stored()[0].bean).toBe('Any coffee');
    });

    it('asks once for the same bean of several brews', async () => {
      await openSeveral(ofBean('Same Pod', 'One'), ofBean(' same pod ', 'Two'));

      expect(uiAlert.showConfirm).toHaveBeenCalledTimes(1);
      expect(names('BEANS')).toEqual(['Any coffee', 'Same Pod']);
      expect(stored().map(({ note, bean }) => [note, bean])).toEqual([
        ['One', 'Same Pod'],
        ['Two', 'Same Pod'],
      ]);
    });

    it('creates the bean from the brew that tells more than its name', async () => {
      await openSeveral(
        brewed('One', {}, { name: 'Same Pod' }),
        ofBean('Same Pod', 'Two'),
      );

      const bean = db.entry<Bean>('BEANS');
      expect(bean.name).toBe('Same Pod');
      expect(bean.bean_information[0].country).toBe('Ethiopia');
      expect(stored().map((brew) => brew.bean)).toEqual([
        'Same Pod',
        'Same Pod',
      ]);
    });

    it('asks once for several new beans and creates none when declined', async () => {
      uiAlert.showConfirm.and.resolveTo('NO');

      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
        ofBean('Third coffee', 'Three'),
      );

      expect(uiAlert.showConfirm).toHaveBeenCalledTimes(1);
      expect(db.writes('BEANS')).toBe(0);
      expect(stored().map((brew) => brew.bean)).toEqual([
        'Any coffee',
        'Any coffee',
        'Any coffee',
      ]);
      expect(stored()[1].note).toBe(
        'Two\n\nBean not linked: "Second coffee" (no match). Using "Any coffee".',
      );
    });

    it('asks once for a missing type of method, whatever its names', async () => {
      await openSeveral(
        byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'One'),
        byMethod('Kitchen', PREPARATION_TYPES.XBLOOM, 'Two'),
        byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'Three'),
      );

      expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
        [
          'BREW_IMPORT_CREATE_PREPARATION_DESCRIPTION',
          'BREW_IMPORT_CREATE_PREPARATION_TITLE',
          true,
          { name: 'xBloom Studio' },
        ],
      ]);
      expect(names('PREPARATION')).toEqual(['Any brewer', 'xBloom Studio']);
      expect(stored().map((brew) => [brew.note, brew.preparation])).toEqual([
        ['One', 'xBloom Studio'],
        ['Two', 'xBloom Studio'],
        ['Three', 'xBloom Studio'],
      ]);
    });

    it('asks for each missing type by itself and replaces a declined one', async () => {
      uiAlert.showConfirm.and.returnValues(
        Promise.resolve('YES'),
        Promise.resolve('NO'),
      );

      await openSeveral(
        byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'One'),
        byMethod('V60', PREPARATION_TYPES.V60, 'Two'),
      );

      expect(uiAlert.showConfirm).toHaveBeenCalledTimes(2);
      expect(names('PREPARATION')).toEqual(['Any brewer', 'xBloom Studio']);
      expect(stored().map((brew) => brew.preparation)).toEqual([
        'xBloom Studio',
        'Any brewer',
      ]);
    });

    it('imports them after creating each missing method', async () => {
      await openSeveral(
        byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'One'),
        byMethod('V60', PREPARATION_TYPES.V60, 'Two'),
      );

      expect(stored().map((brew) => brew.preparation)).toEqual([
        'xBloom Studio',
        'V60',
      ]);
      expect(messages()).toEqual([resultOf(2, 2)]);
    });

    it('asks once for the missing grinders', async () => {
      await openSeveral(
        withGrinder('First grinder', 'One'),
        withGrinder(' first grinder ', 'Two'),
        withGrinder('Second grinder', 'Three'),
      );

      expect(uiAlert.showConfirm.calls.allArgs()).toEqual([
        [
          'BREW_IMPORT_CREATE_MILLS_DESCRIPTION_OTHER {"count":2}',
          'BREW_IMPORT_CREATE_MILLS_TITLE_OTHER {"count":2}',
          false,
        ],
      ]);
      expect(names('MILL')).toEqual(['First grinder', 'Second grinder']);
      expect(stored().map((brew) => brew.mill)).toEqual([
        'First grinder',
        'First grinder',
        'Second grinder',
      ]);
    });

    it('creates one grinder for two names of which one goes on from the other', async () => {
      await openSeveral(
        withGrinder('Any', 'One'),
        withGrinder('Any grinder', 'Two'),
      );

      expect(names('MILL')).toEqual(['Any']);
      expect(stored().map((brew) => [brew.note, brew.mill])).toEqual([
        ['One', 'Any'],
        ['Two\n\nGrinder linked to "Any" from "Any grinder".', 'Any'],
      ]);
    });

    it('takes a new bean as the replacement when it is the first by name', async () => {
      await openSeveral(
        ofBean('A new coffee', 'One'),
        brewed('Two', {}, { name: 'Unknown coffee' }),
      );

      expect(stored().map((brew) => brew.bean)).toEqual([
        'A new coffee',
        'A new coffee',
      ]);
    });

    describe('when a later entry cannot be created', () => {
      const twoBeans = () =>
        openSeveral(
          ofBean('First coffee', 'One'),
          ofBean('Second coffee', 'Two'),
          ofBean('Third coffee', 'Three'),
        );
      const twoMethods = () =>
        openSeveral(
          byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'One'),
          byMethod('V60', PREPARATION_TYPES.V60, 'Two'),
        );

      beforeEach(() => {
        unstorable.add('Second coffee').add('V60');
      });

      it('takes the beans before it back and stores no brew', async () => {
        await twoBeans();

        expect(names('BEANS')).toEqual(['Any coffee']);
        expect(stored()).toEqual([]);
        expect(errors().join()).not.toContain('cleanup incomplete');
        expect(messages()).toEqual([FAILED]);
      });

      it('takes the methods before it back and stores no brew', async () => {
        await twoMethods();

        expect(names('PREPARATION')).toEqual(['Any brewer']);
        expect(stored()).toEqual([]);
        expect(errors().join()).not.toContain('cleanup incomplete');
        expect(messages()).toEqual([FAILED]);
      });

      it('logs a bean that could not be taken back', async () => {
        spyOn(beans, 'removeByUUID').and.resolveTo(false);

        await twoBeans();

        expect(errors()).toContain(
          `Import brew from handoff link failed to roll back bean: ${db.uuids('BEANS')[1]}`,
        );
        expect(errors()).toContain(
          'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
        );
        expect(stored()).toEqual([]);
        expect(messages()).toEqual([FAILED]);
      });

      it('logs a method that could not be taken back', async () => {
        spyOn(preparations, 'removeByUUID').and.resolveTo(false);

        await twoMethods();

        expect(errors()).toContain(
          'Import brews from handoff link cleanup incomplete; some handoff-created preparations may remain on disk.',
        );
        expect(messages()).toEqual([FAILED]);
      });
    });

    it('leaves no new bean when the spinner cannot be shown', async () => {
      uiAlert.showLoadingSpinner.and.rejectWith(new Error('Spinner failed'));

      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      expect(names('BEANS')).toEqual(['Any coffee']);
      expect(stored()).toEqual([]);
      expect(messages()).toEqual([FAILED]);
    });

    it('leaves no new bean when there is no method to brew with', async () => {
      await archive(preparations);

      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      expect(names('BEANS')).toEqual(['Any coffee']);
      expectNothingToImportTo();
    });

    it('imports the others when one fails and tells how many', async () => {
      unstorable.add('Two');

      await openSeveral(brewed('One'), brewed('Two'), brewed('Three'));

      expect(stored().map(({ note }) => note)).toEqual(['One', 'Three']);
      expect(uiAlert.hideLoadingSpinner).toHaveBeenCalledTimes(1);
      expect(messages()).toEqual([resultOf(2, 3)]);
    });

    it('takes all new beans back when every brew fails', async () => {
      unstorable.add('One').add('Two');

      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      expect(names('BEANS')).toEqual(['Any coffee']);
      expect(messages()).toEqual([FAILED]);
    });

    it('takes back only what no stored brew uses', async () => {
      unstorable.add('Two');

      await openSeveral(
        {
          ...ofBean('First coffee', 'One'),
          brew: {
            ...byMethod('xBloom Studio', PREPARATION_TYPES.XBLOOM, 'One').brew,
            grinderName: 'First grinder',
          },
        },
        {
          ...ofBean('Second coffee', 'Two'),
          brew: {
            ...byMethod('V60', PREPARATION_TYPES.V60, 'Two').brew,
            grinderName: 'Second grinder',
          },
        },
      );

      expect(names('BEANS')).toEqual(['Any coffee', 'First coffee']);
      expect(names('PREPARATION')).toEqual(['Any brewer', 'xBloom Studio']);
      expect(names('MILL')).toEqual(['First grinder']);
      expect(messages()).toEqual([resultOf(1, 2)]);
    });

    it('logs when what no brew uses could not be taken back', async () => {
      unstorable.add('Two');
      const remove = spyOn(beans, 'removeByUUID').and.resolveTo(false);

      await openSeveral(
        ofBean('First coffee', 'One'),
        ofBean('Second coffee', 'Two'),
      );

      const [, , second] = db.uuids('BEANS');
      expect(remove.calls.allArgs()).toEqual([[second]]);
      expect(errors()).toContain(
        `Import brew from handoff link failed to roll back bean: ${second}`,
      );
      expect(errors()).toContain(
        'Import brews from handoff link cleanup incomplete; some handoff-created coffees may remain on disk.',
      );
      expect(messages()).toEqual([resultOf(1, 2)]);
    });

    describe('that bring graphs', () => {
      /** The messages as they are shown and closed. */
      let dialogs: string[];

      beforeEach(() => {
        dialogs = [];
        uiAlert.showMessage.and.callFake(async (message) => {
          dialogs.push(message);
          await Promise.resolve();
          dialogs.push('closed');
        });
      });

      async function importBrews(
        ...outcomes: ('stored' | 'graph lost' | 'failed')[]
      ): Promise<void> {
        unstorable.add('failed');
        const graphs = [...outcomes];
        files.replaceInternalFileFromText.and.callFake(() =>
          graphs.shift() === 'graph lost'
            ? Promise.reject(new Error('disk full'))
            : Promise.resolve(),
        );
        await openSeveral(...outcomes.map((outcome) => brewed(outcome)));
      }

      it('says how many were lost, once the result is closed', async () => {
        await importBrews('graph lost', 'stored', 'graph lost');

        expect(dialogs).toEqual([
          'BREW_IMPORT_BATCH_RESULT_OTHER {"imported":3,"count":3}',
          'closed',
          'FILES_NOT_COPIED {"count":2}',
          'closed',
        ]);
      });

      it('does not claim that all the rest came over when a brew did not', async () => {
        await importBrews('graph lost', 'failed', 'stored');

        expect(dialogs).toEqual([
          'BREW_IMPORT_BATCH_RESULT_OTHER {"imported":2,"count":3}',
          'closed',
          'BREW_GRAPH_NOT_SAVED {"count":1}',
          'closed',
        ]);
      });

      it('says nothing more when every graph was kept', async () => {
        await importBrews('stored', 'stored');

        expect(dialogs).toEqual([
          'BREW_IMPORT_BATCH_RESULT_OTHER {"imported":2,"count":2}',
          'closed',
        ]);
      });
    });
  });
});

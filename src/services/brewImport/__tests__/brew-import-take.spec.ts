import { TestBed } from '@angular/core/testing';

import { Platform } from '@ionic/angular';

import { Bean } from '../../../classes/bean/bean';
import { Brew } from '../../../classes/brew/brew';
import { Mill } from '../../../classes/mill/mill';
import { Preparation } from '../../../classes/preparation/preparation';
import { Settings } from '../../../classes/settings/settings';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import type { IHandoffEnvelope } from '../../../interfaces/brew/IHandoff';
import type {
  HandoffChoice,
  HandoffTarget,
} from '../../../stores/brews/brew-handoff-rules';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { UIBeanStorage } from '../../uiBeanStorage';
import { UIBrewStorage } from '../../uiBrewStorage';
import { UIFileHelper } from '../../uiFileHelper';
import { UIMillStorage } from '../../uiMillStorage';
import { UIPreparationStorage } from '../../uiPreparationStorage';
import { UISettingsStorage } from '../../uiSettingsStorage';
import { BrewImportService } from '../brew-import.service';

/** What is taken for the brews, on the real storages. */
describe('BrewImportService.take', () => {
  let db: MemoryDatabase;
  let service: BrewImportService;
  let beans: UIBeanStorage;
  let preparations: UIPreparationStorage;
  let mills: UIMillStorage;
  let bean: string;
  let preparation: string;

  const add = async (
    storage: UIBeanStorage | UIPreparationStorage | UIMillStorage,
    entry: Bean | Preparation | Mill,
    name: string,
  ): Promise<string> => {
    await storage.add(Object.assign(entry, { name }));
    return db.uuids(storage.DB_PATH).at(-1);
  };

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIFileHelper, useValue: {} },
        { provide: Platform, useValue: { is: () => false } },
        {
          provide: UISettingsStorage,
          useValue: { getSettings: () => new Settings() },
        },
      ],
    });
    beans = TestBed.inject(UIBeanStorage);
    preparations = TestBed.inject(UIPreparationStorage);
    mills = TestBed.inject(UIMillStorage);
    for (const storage of [
      beans,
      preparations,
      mills,
      TestBed.inject(UIBrewStorage),
    ]) {
      await storage.initializeStorage();
    }
    bean = await add(beans, new Bean(), 'House');
    preparation = await add(preparations, new Preparation(), 'V60');
    db.set.calls.reset();
    service = TestBed.inject(BrewImportService);
  });

  const brewOf = (beanName: string, note = beanName): IHandoffEnvelope => ({
    v: 1,
    app: { name: 'Any Sender' },
    brew: {
      date: '2026-09-20T12:00:00.000Z',
      waterIn: { value: 300, unit: 'ml' },
      beverageOut: { value: 240, unit: 'g' },
      brewTime: 210,
      grinderName: 'Any grinder',
      preparationMethod: 'xBloom Studio',
      preparationType: PREPARATION_TYPES.XBLOOM,
      note,
    },
    bean: { name: beanName },
    imported: { source: 'any', sourceName: 'Any Sender', schema: 1 },
  });

  const storageOf = (of: HandoffChoice['of']) =>
    ({ bean: beans, preparation: preparations, mill: mills })[of];

  /** As chosen now: what comes later is not known. */
  const created = (of: HandoffChoice['of'], createFrom = 0): HandoffTarget => ({
    createFrom,
    known: new Set(db.uuids(storageOf(of).DB_PATH)),
  });

  const line = (
    of: HandoffChoice['of'],
    to?: HandoffTarget,
    brews = [0],
  ): HandoffChoice => ({ key: `${of}-${brews.join()}`, of, to, brews });

  const uuidsLeft = () => [
    db.uuids('BEANS'),
    db.uuids('PREPARATION'),
    db.uuids('MILL'),
  ];

  async function outcomeOf(...taking: Parameters<BrewImportService['take']>) {
    const taken = await service.take(...taking);
    if ('choose' in taken) {
      throw new Error(`To choose again: ${taken.choose.join()}`);
    }
    return taken;
  }

  /** Refuses the brews with these notes. */
  function refuseBrews(...notes: string[]): void {
    const brews = TestBed.inject(UIBrewStorage);
    const store: typeof brews.addAndConfirm = brews.addAndConfirm.bind(brews);
    spyOn(brews, 'addAndConfirm').and.callFake((brew: Brew, options) =>
      notes.includes(brew.note)
        ? Promise.resolve({ entry: brew, saved: false })
        : store(brew, options),
    );
  }

  it('takes the chosen bean although another has exactly the name', async () => {
    await add(beans, new Bean(), 'Kiambu');

    const { brews } = await outcomeOf(
      [brewOf('Kiambu')],
      [
        line('bean', { uuid: bean }),
        line('preparation', { uuid: preparation }),
      ],
    );

    expect(brews).toEqual(['stored']);
    expect(db.entry<Brew>('BREWS').bean).toBe(bean);
    expect(db.entry<Brew>('BREWS').mill).toBe('');
  });

  it('keeps the chosen burrs, wherever the line of the grinder is', async () => {
    const mill = await add(
      mills,
      Object.assign(new Mill(), {
        burrs: [
          { config: { uuid: 'one', unix_timestamp: 1 }, name: 'One' },
          { config: { uuid: 'two', unix_timestamp: 2 }, name: 'Two' },
        ],
      }),
      'DF64',
    );

    await outcomeOf(
      [brewOf('House')],
      [
        line('mill', { uuid: mill, burr: 'two' }),
        line('bean', { uuid: bean }),
        line('preparation', { uuid: preparation }),
      ],
    );

    expect(db.entry<Brew>('BREWS').mill).toBe(mill);
    expect(db.entry<Brew>('BREWS').mill_burr).toBe('two');
  });

  describe('writes nothing and asks to choose again', () => {
    const takeHouse = () =>
      service.take(
        [brewOf('Kiambu')],
        [
          line('mill', created('mill')),
          line('bean', { uuid: bean }),
          line('preparation', { uuid: preparation }),
        ],
      );

    it('when the chosen bean was deleted', async () => {
      await beans.removeByUUID(bean);
      db.set.calls.reset();

      expect(await takeHouse()).toEqual({ choose: ['bean-0'] });
      expect(db.written()).toEqual([]);
    });

    it('when the chosen method was archived', async () => {
      const [method] = preparations.getAllEntries();
      method.finished = true;
      await preparations.update(method);
      db.set.calls.reset();

      expect(await takeHouse()).toEqual({ choose: ['preparation-0'] });
      expect(db.written()).toEqual([]);
    });

    it('when nothing was chosen for a bean', async () => {
      expect(
        await service.take(
          [brewOf('Kiambu')],
          [line('bean'), line('preparation', created('preparation'))],
        ),
      ).toEqual({ choose: ['bean-0'] });
      expect(db.written()).toEqual([]);
    });
  });

  it('takes bean, method and grinder back when the brew cannot be stored', async () => {
    db.failingWrites.add('BREWS');
    const before = uuidsLeft();

    const { brews, left } = await outcomeOf(
      [brewOf('Kiambu')],
      [
        line('bean', created('bean')),
        line('preparation', created('preparation')),
        line('mill', created('mill')),
      ],
    );

    expect(brews).toEqual(['failed']);
    expect(left).toEqual([]);
    expect(uuidsLeft()).toEqual(before);
    expect(db.writes('BEANS')).toBe(2);
    expect(db.writes('PREPARATION')).toBe(2);
    expect(db.writes('MILL')).toBe(2);
  });

  it('keeps only what the stored ones of five brews use', async () => {
    refuseBrews('2', '4');
    const envelopes = ['1', '2', '3', '4', '5'].map((note) =>
      brewOf(note === '2' || note === '4' ? 'Lost' : 'Kept', note),
    );

    const { brews } = await outcomeOf(envelopes, [
      line('bean', created('bean', 0), [0, 2, 4]),
      line('bean', created('bean', 1), [1, 3]),
      line('preparation', { uuid: preparation }, [0, 1, 2, 3, 4]),
    ]);

    expect(brews).toEqual(['stored', 'failed', 'stored', 'failed', 'stored']);
    expect(beans.getAllEntries().map(({ name }) => name)).toEqual([
      'House',
      'Kept',
    ]);
  });

  describe('once more with the same choices', () => {
    const choices = () => [
      line('bean', created('bean'), [0, 1]),
      line('preparation', { uuid: preparation }, [0, 1]),
    ];

    it('creates no second bean', async () => {
      refuseBrews('second');
      const chosen = choices();
      const envelopes = [brewOf('Kiambu', 'first'), brewOf('Kiambu', 'second')];
      await outcomeOf(envelopes, chosen);
      (
        TestBed.inject(UIBrewStorage).addAndConfirm as jasmine.Spy
      ).and.callThrough();

      const { brews } = await outcomeOf(
        [envelopes[1]],
        chosen.map((choice) => ({ ...choice, brews: [0] })),
      );

      expect(brews).toEqual(['stored']);
      const [, kiambu] = db.uuids('BEANS');
      expect(db.uuids('BEANS')).toEqual([bean, kiambu]);
      expect(db.entries<Brew>('BREWS').map((brew) => brew.bean)).toEqual([
        kiambu,
        kiambu,
      ]);
    });

    it('takes the bean that could not be taken back, which was named', async () => {
      const envelopes = [brewOf('Kiambu', 'first'), brewOf('Kiambu', 'second')];
      const chosen = choices();
      refuseBrews('first', 'second');
      const remove = spyOn(beans, 'removeByUUID').and.resolveTo(false);

      const { brews, left } = await outcomeOf(envelopes, chosen);

      const [, kiambu] = db.uuids('BEANS');
      expect(brews).toEqual(['failed', 'failed']);
      expect(left).toEqual([{ of: 'bean', uuid: kiambu, name: 'Kiambu' }]);

      remove.and.callThrough();
      (
        TestBed.inject(UIBrewStorage).addAndConfirm as jasmine.Spy
      ).and.callThrough();
      expect((await outcomeOf(envelopes, chosen)).brews).toEqual([
        'stored',
        'stored',
      ]);
      expect(db.uuids('BEANS')).toEqual([bean, kiambu]);
      expect(db.entry<Brew>('BREWS').bean).toBe(kiambu);
    });
  });

  it('takes a bean of the name that came since it was chosen to be created', async () => {
    const chosen = [
      line('bean', created('bean')),
      line('preparation', { uuid: preparation }),
    ];
    const since = await add(beans, new Bean(), ' kiambu');

    await outcomeOf([brewOf('Kiambu')], chosen);

    expect(db.uuids('BEANS')).toEqual([bean, since]);
    expect(db.entry<Brew>('BREWS').bean).toBe(since);
  });

  it('does not take back a bean that came since when the brew fails', async () => {
    const chosen = [
      line('bean', created('bean')),
      line('preparation', { uuid: preparation }),
    ];
    const since = await add(beans, new Bean(), 'Kiambu');
    db.failingWrites.add('BREWS');

    await outcomeOf([brewOf('Kiambu')], chosen);

    expect(db.uuids('BEANS')).toEqual([bean, since]);
  });

  it('creates a bean although one of the name was there when that was chosen', async () => {
    const same = await add(beans, new Bean(), 'Kiambu');

    await outcomeOf(
      [brewOf('Kiambu')],
      [
        line('bean', created('bean')),
        line('preparation', { uuid: preparation }),
      ],
    );

    expect(db.uuids('BEANS').length).toBe(3);
    expect(db.entry<Brew>('BREWS').bean).not.toBe(same);
    expect(db.entry<Brew>('BREWS').bean).toBe(db.uuids('BEANS')[2]);
  });

  it('creates a method although one of the name but another type came since', async () => {
    const chosen = [
      line('bean', { uuid: bean }),
      line('preparation', created('preparation')),
    ];
    await add(
      preparations,
      Object.assign(new Preparation(), { type: PREPARATION_TYPES.V60 }),
      'xBloom Studio',
    );

    await outcomeOf([brewOf('House')], chosen);

    expect(db.uuids('PREPARATION').length).toBe(3);
    expect(db.entry<Preparation>('PREPARATION').type).toBe(
      PREPARATION_TYPES.XBLOOM,
    );
  });
});

import { TestBed } from '@angular/core/testing';

import { Bean } from '../../classes/bean/bean';
import { Brew } from '../../classes/brew/brew';
import { Preparation } from '../../classes/preparation/preparation';
import { IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { BrewCommands } from '../../stores/brews/brew-commands';
import { MemoryDatabase } from '../../test-utils/memory-database';
import { createMockUIAlert } from '../../test-utils/mock-services';
import { BrewImportService } from '../brewImport/brew-import.service';
import { HandoffQuestions } from '../brewImport/handoff-questions.service';
import { UIAlert } from '../uiAlert';
import { UIBeanStorage } from '../uiBeanStorage';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIMillStorage } from '../uiMillStorage';
import { UIPreparationStorage } from '../uiPreparationStorage';

const CREATED = 1_700_000_000;

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: CREATED + 100 },
    name: uuid,
    archived: false,
    ...fields,
  };
}

function mill(uuid: string, burrs?: IMillBurr[]): IMill {
  return {
    name: uuid,
    note: '',
    finished: false,
    config: { uuid, unix_timestamp: CREATED },
    attachments: [],
    has_adjustable_speed: false,
    has_timer: false,
    ...(burrs ? { burrs } : {}),
    // A field of a newer app version.
    future_field: { keep: true },
  } as IMill;
}

function storedBrew(
  uuid: string,
  millUuid: string,
  fields: Record<string, unknown> = {},
) {
  return {
    config: { uuid, unix_timestamp: CREATED + 10 },
    mill: millUuid,
    grind_size: '14',
    future_field: 'kept',
    ...fields,
  };
}

/**
 * Burrs are set where every brew is saved, so the brew form, repeating,
 * Barista mode, the import and GaggiMate get them alike.
 */
describe('UIBrewStorage burrs', () => {
  let db: MemoryDatabase;
  let brews: UIBrewStorage;

  const stored = (uuid: string) =>
    (db.values.get('BREWS') as Record<string, unknown>[]).find(
      (brew) => (brew.config as { uuid: string }).uuid === uuid,
    );
  const legacy = (uuid: string) => brews.getEntryByUUID(uuid);

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        { provide: UIAlert, useValue: createMockUIAlert() },
      ],
    });
    db.values.set('MILL', [
      mill('df64', [
        burr('df64', {
          name: 'Original',
          config: { uuid: 'df64', unix_timestamp: CREATED },
        }),
        burr('ssp', { installed_at: CREATED + 500 }),
        burr('old', { archived: true }),
        burr('ek43'),
      ]),
      mill('c40'),
      { ...mill('ek43'), finished: true },
    ]);
    db.values.set('BREWS', [
      storedBrew('on-base', 'df64'),
      storedBrew('on-old', 'df64', { mill_burr: 'old' }),
      storedBrew('on-c40', 'c40'),
      storedBrew('on-ek43', 'df64', { mill_burr: 'ek43' }),
    ]);
    await TestBed.inject(UIMillStorage).initializeStorage();
    brews = TestBed.inject(UIBrewStorage);
    await brews.initializeStorage();
  });

  it('gives a new brew of a grinder with burrs the installed burrs', async () => {
    const brew = new Brew();
    brew.mill = 'df64';
    const added = await brews.add(brew);

    expect(stored(added.config.uuid).mill_burr).toBe('ssp');
  });

  it('leaves the installed burrs in after a brew with others', async () => {
    let now = (CREATED + 1000) * 1000;
    spyOn(Date, 'now').and.callFake(() => (now += 2000));
    const onBase = new Brew();
    onBase.mill = 'df64';
    onBase.mill_burr = 'df64';
    const first = await brews.add(onBase);
    const next = new Brew();
    next.mill = 'df64';
    const added = await brews.add(next);

    expect('mill_burr' in stored(first.config.uuid)).toBeFalse();
    expect(stored(added.config.uuid).mill_burr).toBe('ssp');
  });

  describe('a brew with other burrs than the installed ones', () => {
    let mills: string;

    beforeEach(() => {
      mills = JSON.stringify(db.values.get('MILL'));
      let now = (CREATED + 1000) * 1000;
      spyOn(Date, 'now').and.callFake(() => (now += 2000));
    });

    /** `uuid` was made with them, no grinder is written, the next brew gets the installed ones. */
    async function expectNothingInstalled(uuid: string): Promise<void> {
      expect(stored(uuid).mill).toBe('df64');
      expect(stored(uuid).mill_burr).toBe('ek43');
      const next = new Brew();
      next.mill = 'df64';
      const added = await brews.add(next);

      expect(stored(added.config.uuid).mill_burr).toBe('ssp');
      expect(JSON.stringify(db.values.get('MILL'))).toBe(mills);
    }

    it('installs nothing when it is imported', async () => {
      const beans = TestBed.inject(UIBeanStorage);
      const methods = TestBed.inject(UIPreparationStorage);
      await Promise.all([
        beans.initializeStorage(),
        methods.initializeStorage(),
      ]);
      await beans.add(Object.assign(new Bean(), { name: 'Any' }));
      await methods.add(Object.assign(new Preparation(), { name: 'Any' }));
      const handoff = {
        v: 1,
        app: { name: 'Any Sender', version: '1.0' },
        brew: {
          date: '2026-09-20T12:34:56.000Z',
          waterIn: { value: 300, unit: 'ml' },
          beverageOut: { value: 240, unit: 'g' },
          brewTime: 210,
          // Merged into the other grinder, whose burrs it is now.
          grinderName: 'ek43',
          preparationMethod: 'Any',
          note: '',
        },
        imported: { source: 'any', sourceName: 'Any Sender', schema: 1 },
      } as const;
      const choose = await TestBed.inject(HandoffQuestions).ask(
        [handoff],
        'single',
      );
      const { envelopes, choices } = choose();
      await TestBed.inject(BrewImportService).take(envelopes, choices);
      const brew = brews.getAllEntries().at(-1);

      await expectNothingInstalled(brew.config.uuid);
    });

    it('installs nothing when the brew form or Barista mode saves it', async () => {
      const brew = new Brew();
      brew.mill = 'df64';
      brew.mill_burr = 'ek43';
      const { entry } = await TestBed.inject(BrewCommands).add(brew);

      await expectNothingInstalled(entry.config.uuid);
    });

    it('installs nothing when it is repeated', async () => {
      const copy = legacy('on-ek43');
      const { entry } = await TestBed.inject(BrewCommands).add(copy);

      expect(entry.config.uuid).not.toBe('on-ek43');
      await expectNothingInstalled(entry.config.uuid);
    });
  });

  it('gives each of a batch of new brews the installed burrs', async () => {
    const batch = [new Brew(), new Brew(), new Brew()];
    batch.forEach((one) => (one.mill = 'df64'));
    const { saved, added } = await brews.addMany(batch);

    expect(saved).toBeTrue();
    expect(added.map((one) => one.mill_burr)).toEqual(['ssp', 'ssp', 'ssp']);
  });

  it('keeps the active burrs a new brew names, as an import of a merged grinder does', async () => {
    // Import, intents and GaggiMate add through addAndConfirm as well.
    const brew = new Brew();
    brew.mill = 'df64';
    brew.mill_burr = 'df64';
    const { entry, saved } = await brews.addAndConfirm(brew);

    expect(saved).toBeTrue();
    // The base burrs, not the installed ones; stored without a name.
    expect('mill_burr' in stored(entry.config.uuid)).toBeFalse();
  });

  it('reads an entry updated twice in one save as the first update left it', async () => {
    const moved = legacy('on-c40');
    moved.mill = 'df64';
    moved.mill_burr = 'df64';
    const again = legacy('on-c40');
    again.mill = 'df64';

    expect(
      (await brews.applyChanges({ update: [moved, again] })).saved,
    ).toBeTrue();

    // As updating one by one: the second keeps the grinder, so no burrs are set.
    expect('mill_burr' in stored('on-c40')).toBeFalse();
  });

  it('gives repeated brews with archived burrs the installed ones', async () => {
    const copy = legacy('on-old');
    const { entry } = await brews.addAndConfirm(copy);

    expect(stored(entry.config.uuid).mill_burr).toBe('ssp');
    expect(stored('on-old').mill_burr).toBe('old');
  });

  it('stores no burrs for a grinder without burrs', async () => {
    const brew = new Brew();
    brew.mill = 'c40';
    const added = await brews.add(brew);

    expect('mill_burr' in stored(added.config.uuid)).toBeFalse();
  });

  it('keeps the burrs of an edited brew and fields it does not know', async () => {
    const old = legacy('on-old');
    old.grind_size = '15';
    expect(await brews.update(old)).toBeTrue();
    const base = legacy('on-base');
    base.note = 'edited';
    expect((await brews.applyChanges({ update: [base] })).saved).toBeTrue();

    expect(stored('on-old').mill_burr).toBe('old');
    expect(stored('on-old').future_field).toBe('kept');
    expect('mill_burr' in stored('on-base')).toBeFalse();
    expect(stored('on-base').future_field).toBe('kept');
  });

  it('gives a brew moved to another grinder its installed burrs', async () => {
    const moved = legacy('on-c40');
    moved.mill = 'df64';
    expect(await brews.update(moved)).toBeTrue();
    const back = legacy('on-old');
    back.mill = 'c40';
    expect((await brews.applyChanges({ update: [back] })).saved).toBeTrue();

    expect(stored('on-c40').mill_burr).toBe('ssp');
    expect('mill_burr' in stored('on-old')).toBeFalse();
  });

  it('keeps burrs and unknown fields of a grinder through loading and saving', async () => {
    const mills = TestBed.inject(UIMillStorage);
    const df64 = mills.getByUUID('df64');
    df64.name = 'DF64 Gen 2';
    expect(await mills.update(df64)).toBeTrue();

    const saved = (db.values.get('MILL') as Record<string, unknown>[])[0];
    expect((saved.burrs as IMillBurr[]).map((one) => one.config.uuid)).toEqual([
      'df64',
      'ssp',
      'old',
      'ek43',
    ]);
    expect(saved.future_field).toEqual({ keep: true });
  });
});

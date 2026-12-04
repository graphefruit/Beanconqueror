import { TestBed } from '@angular/core/testing';

import { Brew } from '../../classes/brew/brew';
import { IMill, IMillBurr } from '../../interfaces/mill/iMill';
import { MemoryDatabase } from '../../test-utils/memory-database';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIMillStorage } from '../uiMillStorage';

const CREATED = 1_700_000_000;
const CLICKS = { kind: 'clicks' as const, step: 1, min: 0, max: 40 };

function burr(uuid: string, fields: Partial<IMillBurr> = {}): IMillBurr {
  return {
    config: { uuid, unix_timestamp: CREATED + 100 },
    name: uuid,
    archived: false,
    grind_scale: CLICKS,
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
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('MILL', [
      mill('df64', [
        burr('df64', {
          name: 'Original',
          config: { uuid: 'df64', unix_timestamp: CREATED },
        }),
        burr('ssp', { config: { uuid: 'ssp', unix_timestamp: CREATED + 500 } }),
        burr('old', { archived: true }),
      ]),
      mill('c40'),
    ]);
    db.values.set('BREWS', [
      storedBrew('on-base', 'df64'),
      storedBrew('on-old', 'df64', { mill_burr: 'old' }),
      storedBrew('on-c40', 'c40'),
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

  it('takes the brews saved since into account for the installed burrs', async () => {
    let now = (CREATED + 1000) * 1000;
    spyOn(Date, 'now').and.callFake(() => (now += 2000));
    const first = new Brew();
    first.mill = 'df64';
    await brews.add(first);
    const onBase = new Brew();
    onBase.mill = 'df64';
    onBase.mill_burr = 'df64';
    await brews.add(onBase);
    const next = new Brew();
    next.mill = 'df64';
    const added = await brews.add(next);

    expect('mill_burr' in stored(added.config.uuid)).toBeFalse();
  });

  it('reads the brews once for a batch of new brews', async () => {
    const raw = spyOn(brews, 'getRawEntries').and.callThrough();
    const batch = [new Brew(), new Brew(), new Brew()];
    batch.forEach((one) => (one.mill = 'df64'));
    const { saved, added } = await brews.addMany(batch);

    expect(saved).toBeTrue();
    expect(added.map((one) => one.mill_burr)).toEqual(['ssp', 'ssp', 'ssp']);
    expect(raw).toHaveBeenCalledTimes(1);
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
    ]);
    expect(saved.future_field).toEqual({ keep: true });
  });
});

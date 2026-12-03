import { TestBed } from '@angular/core/testing';

import { Mill } from '../../../classes/mill/mill';
import { IGrindScale, IMill } from '../../../interfaces/mill/iMill';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIMillStorage } from '../../../services/uiMillStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { MillCommands } from '../mill-commands';
import { MillStore } from '../mill.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');
const CLICKS: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 40,
  rc: false,
};
/** An event of a newer app, of a kind this one does not know. */
const NEWER_EVENT = { id: 'n', kind: 'cleaning', at: 5 };
const RED_CLIX: IGrindScale = {
  kind: 'clicks',
  step: 1,
  min: 0,
  max: 80,
  rc: true,
};

function storedMill(uuid: string, fields: Partial<IMill> = {}): IMill {
  const mill = new Mill();
  Object.assign(mill, fields);
  mill.config.uuid = uuid;
  mill.config.unix_timestamp = 1_700_000_000;
  mill.config.created_at = 1_700_000_000_000;
  mill.config.rev = 3;
  return JSON.parse(JSON.stringify(mill)) as IMill;
}

describe('MillCommands', () => {
  let db: MemoryDatabase;
  let storage: UIMillStorage;
  let commands: MillCommands;

  const stored = () => db.values.get('MILL') as IMill[];
  const storedOne = (uuid: string) =>
    stored().find((mill) => mill.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('MILL', [
      storedMill('a', { name: 'Hand', note: 'old', attachments: ['a.jpg'] }),
      storedMill('b', { name: 'Electric', finished: true }),
      storedMill('c', { events: 'broken' as unknown as [] }),
      storedMill('d', { events: [NEWER_EVENT] as unknown as [] }),
    ]);
    // Grinder "a" has a brew, "b" has none.
    db.values.set('BREWS', [
      { mill: 'a', grind_size: '24', config: { uuid: 'x', unix_timestamp: 1 } },
    ]);
    await TestBed.inject(UIBrewStorage).initializeStorage();
    storage = TestBed.inject(UIMillStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(MillCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(MillStore).entries().length).toBe(4);
  });

  it('adds a grinder with a uuid and time of its own, with one save', async () => {
    const mill = new Mill();
    mill.name = 'New';
    mill.has_timer = false;
    const writes = db.writes('MILL');

    expect(await commands.add(mill)).toBeTrue();

    expect(db.writes('MILL')).toBe(writes + 1);
    const added = stored()[4];
    expect(added.name).toBe('New');
    expect(added.has_timer).toBeFalse();
    expect(added.config.uuid).toMatch(/.+/);
    expect(added.config.uuid).not.toBe(mill.config.uuid);
    expect(mill.config.uuid).toBe('');
  });

  it('stores the fields of the form and counts the change up', async () => {
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Hand v2';
    form.note = 'new burrs';
    form.attachments = [];
    form.config.created_at = 1;

    expect(await commands.edit(form)).toBeTrue();

    const mill = storedOne('a');
    expect([mill.name, mill.note, mill.attachments]).toEqual([
      'Hand v2',
      'new burrs',
      [],
    ]);
    expect(mill.config.rev).toBe(4);
    expect(mill.config.updated_at).toBe(NOW);
    expect(mill.config.created_at).toBe(1_700_000_000_000);
    expect(storedOne('b').name).toBe('Electric');
  });

  it('archives a grinder and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
  });

  it('stores nothing for a grinder that is not stored', async () => {
    const writes = db.writes('MILL');
    const form = new Mill();
    form.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();

    expect(db.writes('MILL')).toBe(writes);
  });

  it('leaves the grinders as they were when they could not be saved', async () => {
    db.failingWrites.add('MILL');
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();
    expect(await commands.add(new Mill())).toBeFalse();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Hand');
    expect(storage.getAllEntries().length).toBe(4);
    expect(stored().length).toBe(4);
  });

  function formOf(uuid: string, fields: Partial<IMill> = {}): Mill {
    const form = new Mill();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne(uuid))));
    Object.assign(form, fields);
    return form;
  }

  it('sets up the first scale of a grinder with brews without an event, so its old free-text values count in it', async () => {
    expect(
      await commands.edit(formOf('a', { grind_scale: CLICKS })),
    ).toBeTrue();

    expect(storedOne('a').grind_scale).toEqual(CLICKS);
    expect(storedOne('a').events).toEqual([]);
  });

  it('enters "scale changed" with the old scale in the same write when a grinder with brews gets another scale', async () => {
    await commands.edit(formOf('a', { grind_scale: CLICKS }));
    const writes = db.writes('MILL');

    expect(
      await commands.edit(formOf('a', { grind_scale: RED_CLIX })),
    ).toBeTrue();

    expect(db.writes('MILL')).toBe(writes + 1);
    expect(storedOne('a').grind_scale).toEqual(RED_CLIX);
    expect(storedOne('a').events).toEqual([
      {
        id: jasmine.any(String),
        kind: 'scale',
        at: NOW / 1000,
        old_scale: CLICKS,
      },
    ]);
  });

  it('enters no event when the scale ends as it was stored or the grinder has no brews', async () => {
    await commands.edit(formOf('a', { grind_scale: CLICKS }));
    await commands.edit(formOf('a', { grind_scale: RED_CLIX }));
    await commands.edit(formOf('a', { grind_scale: CLICKS }));
    const form = formOf('a', { grind_scale: RED_CLIX });
    form.grind_scale = { ...CLICKS };
    form.name = 'Renamed';

    expect(await commands.edit(form)).toBeTrue();
    expect(
      await commands.edit(formOf('b', { grind_scale: RED_CLIX })),
    ).toBeTrue();

    expect(storedOne('a').events.length).toBe(2);
    expect(storedOne('a').name).toBe('Renamed');
    expect(storedOne('b').grind_scale).toEqual(RED_CLIX);
    expect(storedOne('b').events).toEqual([]);
  });

  it('keeps the stored events when the form brings an older copy of them', async () => {
    await commands.addEvent('a', { kind: 'zero', day: '2026-03-30' });
    const form = formOf('a');
    form.events = [];

    expect(await commands.edit(form)).toBeTrue();

    expect(storedOne('a').events.length).toBe(1);
  });

  it('restores an archived grinder', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(storedOne('b').finished).toBeFalse();
  });

  it('enters an event by hand from 00:00 of its day, in one write', async () => {
    const writes = db.writes('MILL');

    expect(
      await commands.addEvent('a', {
        kind: 'burrs',
        day: '2026-03-30',
        note: ' SSP ',
      }),
    ).toBeTrue();

    expect(db.writes('MILL')).toBe(writes + 1);
    expect(storedOne('a').events).toEqual([
      {
        id: jasmine.any(String),
        kind: 'burrs',
        at: new Date(2026, 2, 30).getTime() / 1000,
        note: 'SSP',
      },
    ]);
  });

  it('stores no event for a day that does not exist or a damaged list', async () => {
    const writes = db.writes('MILL');

    expect(
      await commands.addEvent('a', { kind: 'zero', day: '2026-02-30' }),
    ).toBeFalse();
    expect(
      await commands.addEvent('c', { kind: 'zero', day: '2026-03-30' }),
    ).toBeFalse();

    expect(db.writes('MILL')).toBe(writes);
    expect(storedOne('c').events as unknown).toBe('broken');
  });

  it('takes an event back and keeps the ones it does not know', async () => {
    await commands.addEvent('d', { kind: 'zero', day: '2026-03-30' });
    const [, added] = storedOne('d').events;
    const writes = db.writes('MILL');

    expect(await commands.removeEvent('d', 'unknown')).toBeFalse();
    expect(await commands.removeEvent('x', added.id)).toBeFalse();
    expect(db.writes('MILL')).toBe(writes);
    expect(await commands.removeEvent('d', added.id)).toBeTrue();

    expect(storedOne('d').events as unknown).toEqual([NEWER_EVENT]);
    expect(db.writes('MILL')).toBe(writes + 1);
  });
});

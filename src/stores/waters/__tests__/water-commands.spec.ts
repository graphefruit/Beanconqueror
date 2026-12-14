import { TestBed } from '@angular/core/testing';

import { Water } from '../../../classes/water/water';
import { IWater } from '../../../interfaces/water/iWater';
import { UIWaterStorage } from '../../../services/uiWaterStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { WaterCommands } from '../water-commands';
import { WaterStore } from '../water.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedWater(uuid: string, fields: Partial<IWater> = {}): IWater {
  const water = new Water();
  Object.assign(water, fields);
  water.config.uuid = uuid;
  water.config.unix_timestamp = 1_700_000_000;
  water.config.created_at = 1_700_000_000_000;
  water.config.rev = 3;
  return JSON.parse(JSON.stringify(water)) as IWater;
}

describe('WaterCommands', () => {
  let db: MemoryDatabase;
  let storage: UIWaterStorage;
  let commands: WaterCommands;

  const stored = () => db.values.get('WATER') as IWater[];
  const storedOne = (uuid: string) =>
    stored().find((water) => water.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('WATER', [
      storedWater('a', { name: 'Tap', note: 'old', calcium: 12 }),
      storedWater('b', { name: 'Glacial', finished: true }),
    ]);
    storage = TestBed.inject(UIWaterStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(WaterCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(WaterStore).entries().length).toBe(2);
  });

  it('adds a water with a uuid and time of its own, with one save', async () => {
    const water = new Water();
    water.name = 'New';
    water.magnesium = 16;
    const writes = db.writes('WATER');

    expect(await commands.add(water)).toBeTrue();

    expect(db.writes('WATER')).toBe(writes + 1);
    const added = stored()[2];
    expect([added.name, added.magnesium]).toEqual(['New', 16]);
    expect(added.config.uuid).toMatch(/.+/);
    expect(water.config.uuid).toBe('');
  });

  it('stores the fields of the form and counts the change up', async () => {
    const form = new Water();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Tap v2';
    form.calcium = 0;
    form.attachments = ['a.jpg'];
    form.config.created_at = 1;

    expect(await commands.edit(form)).toBeTrue();

    const water = storedOne('a');
    expect([water.name, water.calcium, water.note, water.attachments]).toEqual([
      'Tap v2',
      0,
      'old',
      ['a.jpg'],
    ]);
    expect(water.config.rev).toBe(4);
    expect(water.config.updated_at).toBe(NOW);
    expect(water.config.created_at).toBe(1_700_000_000_000);
    expect(storedOne('b').name).toBe('Glacial');
  });

  it('archives a water and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
  });

  it('brings an archived water back and keeps the rest', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(storedOne('b').finished).toBeFalse();
    expect(storedOne('b').name).toBe('Glacial');
  });

  it('puts new photos first, as its cover photo, and keeps the rest, with one save each', async () => {
    const writes = db.writes('WATER');

    expect(await commands.addPhotos('a', ['old.jpg'])).toBeTrue();
    expect(await commands.addPhotos('a', ['new.jpg'])).toBeTrue();

    expect(db.writes('WATER')).toBe(writes + 2);
    expect(storedOne('a').attachments).toEqual(['new.jpg', 'old.jpg']);
    expect(storedOne('a').note).toBe('old');
    expect(storedOne('a').config.rev).toBe(5);
    expect(TestBed.inject(WaterStore).entries()[0].attachments).toEqual([
      'new.jpg',
      'old.jpg',
    ]);
  });

  it('stores nothing for a water that is not stored', async () => {
    const writes = db.writes('WATER');
    const form = new Water();
    form.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();

    expect(db.writes('WATER')).toBe(writes);
  });

  it('leaves the waters as they were when they could not be saved', async () => {
    db.failingWrites.add('WATER');
    const form = new Water();
    form.initializeByObject(JSON.parse(JSON.stringify(storedOne('a'))));
    form.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();
    expect(await commands.add(new Water())).toBeFalse();
    expect(await commands.addPhotos('a', ['new.jpg'])).toBeFalse();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Tap');
    expect(storage.getByUUID('a').attachments).toEqual([]);
    expect(storage.getAllEntries().length).toBe(2);
    expect(stored().length).toBe(2);
    expect(TestBed.inject(WaterStore).entries()[0].name).toBe('Tap');
  });
});

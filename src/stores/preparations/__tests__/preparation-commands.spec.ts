import { TestBed } from '@angular/core/testing';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationTool } from '../../../classes/preparation/preparationTool';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { UIPreparationStorage } from '../../../services/uiPreparationStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { PreparationCommands } from '../preparation-commands';
import { PreparationStore } from '../preparation.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedPreparation(
  uuid: string,
  fields: Partial<IPreparation> = {},
): IPreparation {
  const preparation = new Preparation();
  Object.assign(preparation, fields);
  preparation.config.uuid = uuid;
  preparation.config.unix_timestamp = 1_700_000_000;
  preparation.config.created_at = 1_700_000_000_000;
  preparation.config.rev = 3;
  return JSON.parse(JSON.stringify(preparation)) as IPreparation;
}

describe('PreparationCommands', () => {
  let db: MemoryDatabase;
  let storage: UIPreparationStorage;
  let commands: PreparationCommands;

  const stored = () => db.values.get('PREPARATION') as IPreparation[];
  const storedOne = (uuid: string) =>
    stored().find((preparation) => preparation.config.uuid === uuid);
  const form = (uuid: string) => {
    const preparation = new Preparation();
    preparation.initializeByObject(
      JSON.parse(JSON.stringify(storedOne(uuid))) as IPreparation,
    );
    return preparation;
  };

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    const kettle = new PreparationTool();
    kettle.name = 'Kettle';
    kettle.config.uuid = 'kettle';
    db.values.set('PREPARATION', [
      storedPreparation('a', {
        name: 'V60',
        note: 'old',
        attachments: ['a.jpg'],
        tools: [kettle],
      }),
      storedPreparation('b', { name: 'Jebena', finished: true }),
    ]);
    storage = TestBed.inject(UIPreparationStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(PreparationCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(PreparationStore).entries().length).toBe(2);
  });

  it('adds a method with a uuid and time of its own, with one save', async () => {
    const preparation = new Preparation();
    preparation.name = 'AeroPress';
    preparation.addTool('Paper');
    const writes = db.writes('PREPARATION');

    const uuid = await commands.add(preparation);

    expect(db.writes('PREPARATION')).toBe(writes + 1);
    const added = stored()[2];
    expect(added.config.uuid).toBe(uuid);
    expect(uuid).toMatch(/.+/);
    expect(added.name).toBe('AeroPress');
    expect(added.tools.map((tool) => tool.name)).toEqual(['Paper']);
    expect(preparation.config.uuid).toBe('');
  });

  it('stores the fields of the form and counts the change up', async () => {
    const edited = form('a');
    edited.name = 'V60 02';
    edited.note = 'new';
    edited.attachments = [];
    edited.addTool('Scale');
    edited.config.created_at = 1;

    expect(await commands.edit(edited)).toBeTrue();

    const preparation = storedOne('a');
    expect([
      preparation.name,
      preparation.note,
      preparation.attachments,
      preparation.tools.map((tool) => tool.name),
    ]).toEqual(['V60 02', 'new', [], ['Kettle', 'Scale']]);
    expect(preparation.config.rev).toBe(4);
    expect(preparation.config.updated_at).toBe(NOW);
    expect(preparation.config.created_at).toBe(1_700_000_000_000);
    expect(storedOne('b').name).toBe('Jebena');
  });

  it('archives a method and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
    expect(storedOne('a').tools.length).toBe(1);
  });

  it('stores nothing for a method that is not stored', async () => {
    const writes = db.writes('PREPARATION');
    const missing = new Preparation();
    missing.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit(missing)).toBeFalse();

    expect(db.writes('PREPARATION')).toBe(writes);
  });

  it('leaves the methods as they were when they could not be saved', async () => {
    db.failingWrites.add('PREPARATION');
    const edited = form('a');
    edited.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit(edited)).toBeFalse();
    expect(await commands.add(new Preparation())).toBeUndefined();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('V60');
    expect(storage.getAllEntries().length).toBe(2);
    expect(stored().length).toBe(2);
    expect(TestBed.inject(PreparationStore).entries()[0].name).toBe('V60');
  });
});

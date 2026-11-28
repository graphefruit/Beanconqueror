import { TestBed } from '@angular/core/testing';

import { RoastingMachine } from '../../../classes/roasting-machine/roasting-machine';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { UIRoastingMachineStorage } from '../../../services/uiRoastingMachineStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { RoastingMachineCommands } from '../roasting-machine-commands';
import {
  RoastingMachineStore,
  toLegacyRoastingMachine,
} from '../roasting-machine.store';

const NOW = Date.parse('2026-04-01T09:00:00.000Z');

function storedMachine(
  uuid: string,
  fields: Partial<IRoastingMachine> = {},
): IRoastingMachine {
  const machine = new RoastingMachine();
  Object.assign(machine, fields);
  machine.config.uuid = uuid;
  machine.config.unix_timestamp = 1_700_000_000;
  machine.config.created_at = 1_700_000_000_000;
  machine.config.rev = 3;
  return JSON.parse(JSON.stringify(machine)) as IRoastingMachine;
}

describe('RoastingMachineCommands', () => {
  let db: MemoryDatabase;
  let storage: UIRoastingMachineStorage;
  let commands: RoastingMachineCommands;

  const stored = () => db.values.get('ROASTING_MACHINES') as IRoastingMachine[];
  const storedOne = (uuid: string) =>
    stored().find((machine) => machine.config.uuid === uuid);

  beforeEach(async () => {
    spyOn(Date, 'now').and.returnValue(NOW);
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('ROASTING_MACHINES', [
      storedMachine('a', { name: 'Gene', note: 'old', attachments: ['a.jpg'] }),
      storedMachine('b', { name: 'Behmor', finished: true }),
    ]);
    storage = TestBed.inject(UIRoastingMachineStorage);
    await storage.initializeStorage();
    commands = TestBed.inject(RoastingMachineCommands);
    // The store has read the collection.
    await Promise.resolve();
    expect(TestBed.inject(RoastingMachineStore).entries().length).toBe(2);
  });

  it('adds a machine with a uuid and time of its own, with one save', async () => {
    const machine = new RoastingMachine();
    machine.name = 'New';
    const writes = db.writes('ROASTING_MACHINES');

    expect(await commands.add(machine)).toBeTrue();

    expect(db.writes('ROASTING_MACHINES')).toBe(writes + 1);
    const added = stored()[2];
    expect(added.name).toBe('New');
    expect(added.finished).toBeFalse();
    expect(added.config.uuid).toMatch(/.+/);
    expect(machine.config.uuid).toBe('');
  });

  it('stores the fields of the form and counts the change up', async () => {
    const form = toLegacyRoastingMachine(storedOne('a'));
    form.name = 'Gene v2';
    form.note = 'new drum';
    form.finished = true;
    form.attachments = [];
    form.config.created_at = 1;

    expect(await commands.edit(form)).toBeTrue();

    const machine = storedOne('a');
    expect([
      machine.name,
      machine.note,
      machine.finished,
      machine.attachments,
    ]).toEqual(['Gene v2', 'new drum', true, []]);
    expect(machine.config.rev).toBe(4);
    expect(machine.config.updated_at).toBe(NOW);
    expect(machine.config.created_at).toBe(1_700_000_000_000);
    expect(storedOne('b').name).toBe('Behmor');
  });

  it('archives a machine and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
  });

  it('stores nothing for a machine that is not stored', async () => {
    const writes = db.writes('ROASTING_MACHINES');
    const form = new RoastingMachine();
    form.config.uuid = 'x';

    expect(await commands.archive('x')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();

    expect(db.writes('ROASTING_MACHINES')).toBe(writes);
  });

  it('leaves the machines as they were when they could not be saved', async () => {
    db.failingWrites.add('ROASTING_MACHINES');
    const form = toLegacyRoastingMachine(storedOne('a'));
    form.name = 'Lost';

    expect(await commands.archive('a')).toBeFalse();
    expect(await commands.edit(form)).toBeFalse();
    expect(await commands.add(new RoastingMachine())).toBeFalse();

    expect(storage.getByUUID('a').finished).toBeFalse();
    expect(storage.getByUUID('a').name).toBe('Gene');
    expect(storage.getAllEntries().length).toBe(2);
    expect(stored().length).toBe(2);
  });

  it('reports a deletion that failed without a message of the storage', async () => {
    spyOn(storage, 'removeManyByUUID').and.rejectWith(new Error('gone'));

    expect(await commands.delete('a')).toBe('failed');
    expect(stored().length).toBe(2);
  });
});

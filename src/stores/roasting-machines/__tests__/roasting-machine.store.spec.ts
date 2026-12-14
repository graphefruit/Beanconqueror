import { TestBed } from '@angular/core/testing';

import { RoastingMachine } from '../../../classes/roasting-machine/roasting-machine';
import { IRoastingMachine } from '../../../interfaces/roasting-machine/iRoastingMachine';
import { UIRoastingMachineStorage } from '../../../services/uiRoastingMachineStorage';
import { createLegacyBackup } from '../../../test-utils/legacy-data-fixture';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import { byName } from '../roasting-machine-rules';
import {
  ingestRoastingMachine,
  RoastingMachineStore,
  toLegacyRoastingMachine,
} from '../roasting-machine.store';

describe('ingestRoastingMachine', () => {
  it('fills in what an older stored machine does not have, like the machine storage', () => {
    const older = { name: 'Old', config: { uuid: 'a', unix_timestamp: 1 } };

    const machine = ingestRoastingMachine(JSON.stringify(older));

    expect(machine).not.toBeInstanceOf(RoastingMachine);
    expect(machine).toEqual({
      name: 'Old',
      note: '',
      config: { uuid: 'a', unix_timestamp: 1 },
      finished: false,
      attachments: [],
    } as IRoastingMachine);
  });

  it('reads a name an old backup holds as null or a number as text, so the machine page lists it', () => {
    const stored = [
      ...createLegacyBackup().ROASTING_MACHINES,
      { name: 1904, config: { uuid: 'r1' } },
      { name: 'Aillio', config: { uuid: 'r2' } },
    ].map((entry) => ingestRoastingMachine(JSON.stringify(entry)));

    expect(byName(stored).map((machine) => machine.name)).toEqual([
      '',
      '1904',
      'Aillio',
    ]);
  });
});

describe('toLegacyRoastingMachine', () => {
  it('hands legacy code a machine it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestRoastingMachine(
        JSON.stringify({ name: 'Entry', attachments: ['a.jpg'] }),
      ),
    );

    const machine = toLegacyRoastingMachine(entry);
    machine.attachments.push('b.jpg');
    machine.name = 'Changed';

    expect(machine).toBeInstanceOf(RoastingMachine);
    expect(entry.name).toBe('Entry');
    expect(entry.attachments).toEqual(['a.jpg']);
  });
});

describe('RoastingMachineStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIRoastingMachineStorage, useValue: source }],
    });
  });

  it('reads the stored machines and saves a change as a machine', async () => {
    const store = TestBed.inject(RoastingMachineStore);
    await source.load([{ name: 'One', config: { uuid: 'r1' } }]);

    expect(store.entries().map((machine) => machine.name)).toEqual(['One']);

    const saved = await store.update('r1', (machine) => {
      machine.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});

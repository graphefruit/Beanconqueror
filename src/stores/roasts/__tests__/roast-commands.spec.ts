import { TestBed } from '@angular/core/testing';

import { IBean } from '../../../interfaces/bean/iBean';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { DeleteCommands } from '../../delete-commands';
import { RoastCommands } from '../roast-commands';

describe('RoastCommands', () => {
  let db: MemoryDatabase;
  let counts: { deleted: number; kept: number };
  let commands: RoastCommands;

  const roasted = (uuid: string): IBean =>
    ({
      config: { uuid, unix_timestamp: 1 },
      name: 'Kenya',
      weight: 101,
      frozenGroupId: '',
      bean_roast_information: {
        bean_uuid: 'kenya',
        green_bean_weight: 120,
        roast_length: 580,
      },
    }) as IBean;

  beforeEach(async () => {
    db = new MemoryDatabase();
    // A brew of two beans keeps going without this one: it is "kept", not deleted.
    counts = { deleted: 0, kept: 0 };
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        {
          provide: DeleteCommands,
          useValue: {
            brewCount: () => counts.deleted,
            beanBrewCounts: () => counts,
          },
        },
      ],
    });
    db.values.set('BEANS', [roasted('a')]);
    await TestBed.inject(UIBeanStorage).initializeStorage();
    commands = TestBed.inject(RoastCommands);
  });

  it('takes back a recorded roast nobody uses yet', async () => {
    expect(await commands.undoRecord('a')).toBe('removed');
    expect(db.uuids('BEANS')).toEqual([]);
  });

  it('keeps a recorded roast that a brew of several beans uses by now', async () => {
    counts.kept = 1;
    const writes = db.writes('BEANS');

    expect(await commands.undoRecord('a')).toBe('used');
    expect(db.uuids('BEANS')).toEqual(['a']);
    expect(db.writes('BEANS')).toBe(writes);
  });

  it('keeps a recorded roast that a brew of its own uses by now', async () => {
    counts.deleted = 1;

    expect(await commands.undoRecord('a')).toBe('used');
  });

  it('says when taking back could not be stored', async () => {
    db.failingWrites.add('BEANS');

    expect(await commands.undoRecord('a')).toBe('failed');
  });

  it('counts a bean deleted elsewhere meanwhile as taken back', async () => {
    const writes = db.writes('BEANS');

    expect(await commands.undoRecord('none')).toBe('removed');
    expect(db.writes('BEANS')).toBe(writes);
  });

  it('writes nothing for an edit that changes nothing', async () => {
    const writes = db.writes('BEANS');

    expect(
      await commands.editRoast('a', {
        shared: { roast_length: 580 },
        own: {},
      }),
    ).toEqual([]);
    expect(db.writes('BEANS')).toBe(writes);
  });
});

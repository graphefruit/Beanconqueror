import { TestBed } from '@angular/core/testing';

import { Accessory } from '../../../classes/accessory/accessory';
import { IAccessory } from '../../../interfaces/accessory/iAccessory';
import { UIAccessoryStorage } from '../../../services/uiAccessoryStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { AccessoryCommands } from '../accessory-commands';

describe('AccessoryCommands', () => {
  let db: MemoryDatabase;
  let commands: AccessoryCommands;

  const storedOne = (uuid?: string) => db.entry<IAccessory>('ACCESSORY', uuid);

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('ACCESSORY', [
      {
        name: 'Basket',
        kind: 'espresso',
        note: 'old',
        attachments: ['old.jpg'],
        finished: false,
        tool_uuids: ['tool'],
        config: { uuid: 'basket', unix_timestamp: 1, rev: 3 },
      },
    ]);
    await TestBed.inject(UIAccessoryStorage).initializeStorage();
    commands = TestBed.inject(AccessoryCommands);
    // The store has read the collection.
    await Promise.resolve();
  });

  it('adds one and resolves the uuid it got', async () => {
    const accessory = new Accessory();
    accessory.name = 'Tamper';

    const uuid = await commands.add(accessory);

    expect(uuid).toMatch(/.+/);
    expect(storedOne(uuid).name).toBe('Tamper');
    expect(storedOne(uuid).kind).toBe('general');
  });

  it('stores the fields of the form and keeps the others', async () => {
    expect(
      await commands.edit('basket', {
        name: 'Basket 18 g',
        kind: 'general',
        config: { uuid: 'other', unix_timestamp: 9 },
      }),
    ).toBeTrue();

    expect(storedOne('basket')).toEqual(
      jasmine.objectContaining({
        name: 'Basket 18 g',
        kind: 'general',
        note: 'old',
        tool_uuids: ['tool'],
      }),
    );
    expect(storedOne('basket').config.unix_timestamp).toBe(1);
    expect(storedOne('basket').config.rev).toBe(4);
  });

  it('puts a new photo first', async () => {
    expect(await commands.addPhotos('basket', ['new.jpg'])).toBeTrue();

    expect(storedOne('basket').attachments).toEqual(['new.jpg', 'old.jpg']);
  });

  it('archives one and brings it back', async () => {
    expect(await commands.archive('basket')).toBeTrue();
    expect(storedOne('basket').finished).toBeTrue();

    expect(await commands.unarchive('basket')).toBeTrue();
    expect(storedOne('basket').finished).toBeFalse();
  });

  it('changes nothing when it cannot be saved', async () => {
    db.failingWrites.add('ACCESSORY');

    expect(await commands.add(new Accessory())).toBeUndefined();
    expect(await commands.edit('basket', { name: 'Lost' })).toBeFalse();
    expect(await commands.archive('basket')).toBeFalse();

    expect(db.entries('ACCESSORY').length).toBe(1);
    expect(storedOne('basket').name).toBe('Basket');
    expect(storedOne('basket').finished).toBeFalse();
  });
});

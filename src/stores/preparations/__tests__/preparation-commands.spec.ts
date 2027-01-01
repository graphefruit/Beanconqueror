import { TestBed } from '@angular/core/testing';

import { Preparation } from '../../../classes/preparation/preparation';
import { PreparationTool } from '../../../classes/preparation/preparationTool';
import { PreparationDeviceType } from '../../../classes/preparationDevice';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { IConnectedPreparationDevice } from '../../../interfaces/preparationDevices/iConnectedPreparationDevice';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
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

  const stored = () => db.entries<IPreparation>('PREPARATION');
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

  it('lets every method record the water with one save, without touching those that do', async () => {
    db.values.set(
      'PREPARATION',
      stored().map((preparation, index) => ({
        ...preparation,
        manage_parameters: {
          ...preparation.manage_parameters,
          water: index === 1,
        },
      })),
    );
    await storage.reinitializeStorage();
    const writes = db.writes('PREPARATION');

    expect(await commands.recordField('water')).toBeTrue();

    expect(db.writes('PREPARATION')).toBe(writes + 1);
    expect(stored().map((each) => each.manage_parameters.water)).toEqual([
      true,
      true,
    ]);
    expect(storedOne('a').config.rev).toBe(4);
    expect(storedOne('b').config.rev).toBe(3);
  });

  it('records the water in no method when the methods could not be saved', async () => {
    db.values.set(
      'PREPARATION',
      stored().map((preparation) => ({
        ...preparation,
        manage_parameters: { ...preparation.manage_parameters, water: false },
      })),
    );
    await storage.reinitializeStorage();
    db.failingWrites.add('PREPARATION');

    expect(await commands.recordField('water')).toBeFalse();

    expect(stored().map((each) => each.manage_parameters.water)).toEqual([
      false,
      false,
    ]);
    expect(storage.getByUUID('a').manage_parameters.water).toBeFalse();
  });

  it('archives a method and keeps the rest', async () => {
    expect(await commands.archive('a')).toBeTrue();

    expect(storedOne('a').finished).toBeTrue();
    expect(storedOne('a').note).toBe('old');
    expect(storedOne('a').tools.length).toBe(1);
  });

  it('brings an archived method back and keeps the rest', async () => {
    expect(await commands.unarchive('b')).toBeTrue();

    expect(storedOne('b').finished).toBeFalse();
    expect(storedOne('b').name).toBe('Jebena');
    expect(await commands.unarchive('x')).toBeFalse();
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

  describe('custom parameters', () => {
    it('merges the switches that change into what is stored, in one write', async () => {
      const writes = db.writes('PREPARATION');

      expect(
        await commands.saveCustomParameters('a', {
          use_custom_parameters: true,
          manage_parameters: { grind_size: false },
          default_last_coffee_parameters: { brew_temperature: false },
          brew_order: { before: { grind_size: 7 } },
        }),
      ).toBeTrue();

      expect(db.writes('PREPARATION')).toBe(writes + 1);
      const preparation = storedOne('a');
      expect(preparation.use_custom_parameters).toBeTrue();
      expect(preparation.manage_parameters.grind_size).toBeFalse();
      // The switches it does not name stay as stored.
      expect(preparation.manage_parameters.brew_time).toBeTrue();
      expect(
        preparation.default_last_coffee_parameters.brew_temperature,
      ).toBeFalse();
      expect(preparation.brew_order.before.grind_size).toBe(7);
      expect(preparation.name).toBe('V60');
      expect(preparation.tools.map((tool) => tool.name)).toEqual(['Kettle']);
      expect(preparation.config.rev).toBe(4);
      // The legacy storage, which the brew form reads, has them too.
      expect(storage.getByUUID('a').manage_parameters.grind_size).toBeFalse();
      expect(storage.getByUUID('a').use_custom_parameters).toBeTrue();
    });

    it('keeps the views of the card when a switch of the form changes after them', async () => {
      await commands.saveCardView('a', {
        visible_list_view_parameters: { water: true },
        card_view: { compact: ['rating'] },
      });

      await commands.saveCustomParameters('a', {
        manage_parameters: { grind_size: false },
      });

      expect(storedOne('a').card_view).toEqual({ compact: ['rating'] });
      expect(storedOne('a').visible_list_view_parameters.water).toBeTrue();
      expect(storedOne('a').manage_parameters.grind_size).toBeFalse();
    });

    it('takes the fields of the template only while the method has none of its own, else the change alone', async () => {
      const template = {
        use_custom_parameters: true,
        manage_parameters: { grind_size: true, tds: true },
        card_view: { compact: [] },
      };
      const change = {
        sets: { manage_parameters: { tds: true } },
        card: { card_view: { order: ['tds' as const] } },
      };
      await commands.saveCustomParameters('a', template, change);
      expect(storedOne('a').card_view).toEqual({ compact: [] });

      await commands.saveCustomParameters('a', {
        manage_parameters: { grind_size: false, tds: false },
        card_view: { compact: ['rating'] },
      });
      await commands.saveCustomParameters('a', template, change);
      expect(storedOne('a').manage_parameters.grind_size).toBeFalse();
      expect(storedOne('a').manage_parameters.tds).toBeTrue();
      expect(storedOne('a').card_view).toEqual({
        compact: ['rating'],
        order: ['tds'],
      });
    });

    it('takes the views over whole with the own fields and back', async () => {
      await commands.saveCardView('a', { card_view: { detailed: ['water'] } });

      await commands.saveCustomParameters('a', {
        use_custom_parameters: true,
        card_view: { compact: [] },
      });
      expect(storedOne('a').card_view).toEqual({ compact: [] });

      await commands.saveCustomParameters('a', {
        use_custom_parameters: false,
        card_view: { detailed: ['water'] },
      });
      expect(storedOne('a').card_view).toEqual({ detailed: ['water'] });
    });

    it('reads data of older versions: no views, foreign keys in the order, missing switches', async () => {
      const old = storedPreparation('o', { name: 'Old' });
      delete old.card_view;
      (old as unknown as Record<string, unknown>).manage_parameters = {
        grind_size: true,
      };
      db.values.set('PREPARATION', [...stored(), old]);
      await storage.reinitializeStorage();
      await commands.saveCardView('o', {
        card_view: { order: ['zz_newer' as never, 'tds'] },
      });

      expect(
        await commands.saveCustomParameters('o', {
          manage_parameters: { tds: false },
        }),
      ).toBeTrue();

      const preparation = storedOne('o');
      expect(preparation.manage_parameters).toEqual(
        jasmine.objectContaining({ grind_size: true, tds: false }),
      );
      expect(preparation.card_view?.order as string[]).toEqual([
        'zz_newer',
        'tds',
      ]);
    });

    it('keeps the custom parameters as stored when they could not be saved', async () => {
      db.failingWrites.add('PREPARATION');

      expect(
        await commands.saveCustomParameters('a', {
          use_custom_parameters: true,
        }),
      ).toBeFalse();

      expect(storedOne('a').use_custom_parameters).toBeFalse();
      expect(storage.getByUUID('a').use_custom_parameters).toBeFalse();
      db.failingWrites.delete('PREPARATION');
      expect(
        await commands.saveCustomParameters('x', {
          use_custom_parameters: true,
        }),
      ).toBeFalse();
    });
  });

  describe('views of the card', () => {
    it('merges a change into what is stored, keeping a change made in between', async () => {
      const writes = db.writes('PREPARATION');
      expect(
        await commands.saveCardView('a', {
          visible_list_view_parameters: { water: true },
          card_view: { compact: ['brew_time'] },
        }),
      ).toBeTrue();
      expect(
        await commands.saveCardView('a', { card_view: { order: ['tds'] } }),
      ).toBeTrue();

      expect(db.writes('PREPARATION')).toBe(writes + 2);
      const preparation = storedOne('a');
      expect(preparation.card_view).toEqual({
        compact: ['brew_time'],
        order: ['tds'],
      });
      expect(preparation.visible_list_view_parameters.water).toBeTrue();
    });
  });

  describe('showing TDS everywhere', () => {
    const shown = () =>
      stored().map((preparation) => preparation.manage_parameters.tds);

    it('shows it in every method with one save, and nothing else changes', async () => {
      const before = storedOne('a');
      const writes = db.writes('PREPARATION');

      expect(await commands.showTdsEverywhere()).toBeTrue();

      expect(db.writes('PREPARATION')).toBe(writes + 1);
      expect(shown()).toEqual([true, true]);
      expect(storedOne('a').name).toBe(before.name);
      expect(storedOne('a').tools).toEqual(before.tools);
      expect(storage.getByUUID('b').manage_parameters.tds).toBeTrue();
    });

    it('writes nothing when every method shows it', async () => {
      await commands.showTdsEverywhere();
      const writes = db.writes('PREPARATION');

      expect(await commands.showTdsEverywhere()).toBeTrue();

      expect(db.writes('PREPARATION')).toBe(writes);
    });

    it('leaves every method as it was when they could not be saved', async () => {
      db.failingWrites.add('PREPARATION');

      expect(await commands.showTdsEverywhere()).toBeFalse();

      expect(shown()).toEqual([false, false]);
      expect(storage.getByUUID('a').manage_parameters.tds).toBeFalse();
    });

    it('resolves false when the methods cannot be read', async () => {
      spyOn(TestBed.inject(PreparationStore), 'entries').and.throwError(
        'broken',
      );

      expect(await commands.showTdsEverywhere()).toBeFalse();

      expect(shown()).toEqual([false, false]);
    });
  });

  describe('with the connected device', () => {
    const xenia = (device: IConnectedPreparationDevice) => ({
      ...device,
      type: PreparationDeviceType.XENIA,
      url: 'http://192.168.1.20',
      customParams: { apiVersion: 'V2' },
    });

    it('stores only the device the change makes of the stored one, as a copy', async () => {
      const writes = db.writes('PREPARATION');
      let handedOut = {} as IConnectedPreparationDevice;

      expect(
        await commands.saveConnectedDevice('a', (device) => {
          expect(device.type).toBe(PreparationDeviceType.NONE);
          handedOut = xenia(device);
          return handedOut;
        }),
      ).toBeTrue();

      expect(db.writes('PREPARATION')).toBe(writes + 1);
      const preparation = storedOne('a');
      expect(preparation.connectedPreparationDevice).toEqual({
        type: PreparationDeviceType.XENIA,
        url: 'http://192.168.1.20',
        bluetoothId: '',
        bluetoothName: '',
        customParams: { apiVersion: 'V2' },
      });
      expect(preparation.name).toBe('V60');
      expect(preparation.config.rev).toBe(4);
      handedOut.url = 'changed';
      expect(
        TestBed.inject(PreparationStore).entries()[0].connectedPreparationDevice
          .url,
      ).toBe('http://192.168.1.20');
      // The legacy storage, which the brew form reads, has it too.
      expect(storage.getByUUID('a').connectedPreparationDevice.type).toBe(
        PreparationDeviceType.XENIA,
      );
    });

    it('starts each change from the device the one before stored', async () => {
      const param =
        (key: string, value: unknown) =>
        (device: IConnectedPreparationDevice) => ({
          ...device,
          customParams: { ...device.customParams, [key]: value },
        });

      expect(
        await Promise.all([
          commands.saveConnectedDevice('a', param('deckLight', 40)),
          commands.saveConnectedDevice('a', param('purgeSeconds', 3)),
        ]),
      ).toEqual([true, true]);

      expect(storedOne('a').connectedPreparationDevice.customParams).toEqual(
        jasmine.objectContaining({ deckLight: 40, purgeSeconds: 3 }),
      );
    });

    it('keeps the device as stored when it could not be saved', async () => {
      db.failingWrites.add('PREPARATION');

      expect(await commands.saveConnectedDevice('a', xenia)).toBeFalse();

      expect(storedOne('a').connectedPreparationDevice.type).toBe(
        PreparationDeviceType.NONE,
      );
      expect(await commands.saveConnectedDevice('x', xenia)).toBeFalse();
    });
  });

  describe('with the tools', () => {
    const tool = (name: string) => ({
      name,
      archived: false,
      config: { uuid: name, unix_timestamp: 1 },
    });
    let brews: UIBrewStorage;
    const storedBrews = () =>
      db.values.get('BREWS') as {
        config: { uuid: string; rev?: number };
        method_of_preparation_tools: string[];
      }[];

    beforeEach(async () => {
      db.values.set('BREWS', [
        {
          config: { uuid: 'brew-1', unix_timestamp: 1, rev: 1 },
          method_of_preparation: 'a',
          method_of_preparation_tools: ['kettle', 'other'],
          // Kept as stored, not converted as a brew instance would.
          grind_size: '12',
        },
        {
          config: { uuid: 'brew-2', unix_timestamp: 1, rev: 1 },
          method_of_preparation: 'a',
          method_of_preparation_tools: ['other'],
        },
      ]);
      brews = TestBed.inject(UIBrewStorage);
      await brews.initializeStorage();
    });

    it('stores a changed tool and nothing else of the method', async () => {
      expect(
        await commands.saveTool('a', {
          name: 'Kettle 02',
          archived: true,
          config: { ...storedOne('a').tools[0].config },
        }),
      ).toBeTrue();

      const preparation = storedOne('a');
      expect(
        preparation.tools.map((tool) => [tool.name, tool.archived]),
      ).toEqual([['Kettle 02', true]]);
      expect(preparation.name).toBe('V60');
      expect(preparation.config.rev).toBe(4);
    });

    it('adds a tool the method does not have yet', async () => {
      const scale = new PreparationTool();
      scale.name = 'Scale';
      scale.config.uuid = 'scale';

      expect(await commands.saveTool('a', scale)).toBeTrue();

      expect(storedOne('a').tools.map((tool) => tool.name)).toEqual([
        'Kettle',
        'Scale',
      ]);
    });

    it('adds several tools with one save', async () => {
      expect(
        await commands.saveTool('a', tool('Scale'), tool('Timer')),
      ).toBeTrue();

      const preparation = storedOne('a');
      expect(preparation.tools.map((t) => t.name)).toEqual([
        'Kettle',
        'Scale',
        'Timer',
      ]);
      expect(preparation.config.rev).toBe(4);
    });

    it('orders the tools as stored then: one gone stays gone, one not listed comes first', async () => {
      await commands.saveTool('a', tool('Scale'), tool('Timer'));

      expect(
        await commands.sortTools('a', ['Timer', 'gone', 'kettle']),
      ).toBeTrue();

      expect(storedOne('a').tools.map((t) => t.name)).toEqual([
        'Scale',
        'Timer',
        'Kettle',
      ]);
      expect(await commands.sortTools('x', ['Timer'])).toBeFalse();
    });

    it('replaces a tool the method has and adds a new one, without doubling', async () => {
      const kettle = storedOne('a').tools[0];

      expect(
        await commands.saveTool(
          'a',
          { ...kettle, name: 'Kettle 02' },
          {
            name: 'Scale',
            archived: false,
            config: { uuid: 'scale', unix_timestamp: 1 },
          },
        ),
      ).toBeTrue();

      expect(storedOne('a').tools.map((t) => [t.config.uuid, t.name])).toEqual([
        [kettle.config.uuid, 'Kettle 02'],
        ['scale', 'Scale'],
      ]);
    });

    it('takes a deleted tool out of the brews with one save, then out of the method', async () => {
      const writes = db.set.calls.count();

      expect(await commands.deleteTool('a', 'kettle')).toBeTrue();

      expect(
        db.set.calls
          .allArgs()
          .slice(writes)
          .map(([key]) => key as string),
      ).toEqual(['BREWS', 'PREPARATION']);
      expect(storedOne('a').tools).toEqual([]);
      expect(storedOne('a').config.rev).toBe(4);
      const [first, second] = storedBrews();
      expect(first.method_of_preparation_tools).toEqual(['other']);
      expect(first.config.rev).toBe(2);
      expect((first as unknown as { grind_size: unknown }).grind_size).toBe(
        '12',
      );
      expect(second.config.rev).toBe(1);
    });

    it('writes nothing for a tool the stored method does not have', async () => {
      const writes = db.set.calls.count();

      expect(await commands.deleteTool('a', 'scale')).toBeTrue();

      expect(db.set.calls.count()).toBe(writes);
    });

    it('writes nothing for a method that is not stored', async () => {
      const writes = db.set.calls.count();

      expect(await commands.deleteTool('x', 'kettle')).toBeFalse();

      expect(db.set.calls.count()).toBe(writes);
    });

    it('keeps the tool in brews and method when the brews could not be saved', async () => {
      db.failingWrites.add('BREWS');

      expect(await commands.deleteTool('a', 'kettle')).toBeFalse();

      expect(storedOne('a').tools.length).toBe(1);
      expect(storedBrews()[0].method_of_preparation_tools).toEqual([
        'kettle',
        'other',
      ]);
      expect(
        brews.getEntryByUUID('brew-1').method_of_preparation_tools,
      ).toEqual(['kettle', 'other']);
    });

    it('leaves the method with the tool when it could not be saved after the brews', async () => {
      db.failingWrites.add('PREPARATION');

      expect(await commands.deleteTool('a', 'kettle')).toBeFalse();

      expect(storage.getByUUID('a').tools.length).toBe(1);
      expect(storedBrews()[0].method_of_preparation_tools).toEqual(['other']);
    });

    it('resolves false when the brews cannot be read', async () => {
      spyOn(brews, 'getRawEntries').and.throwError('broken');

      expect(await commands.deleteTool('a', 'kettle')).toBeFalse();

      expect(storedOne('a').tools.length).toBe(1);
    });
  });
});

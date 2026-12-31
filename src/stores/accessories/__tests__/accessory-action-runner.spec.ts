import { TestBed } from '@angular/core/testing';

import { Settings } from '../../../classes/settings/settings';
import { UIAccessoryStorage } from '../../../services/uiAccessoryStorage';
import { UIAlert } from '../../../services/uiAlert';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { UIBrewStorage } from '../../../services/uiBrewStorage';
import { UIExportImportHelper } from '../../../services/uiExportImportHelper';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { UIToast } from '../../../services/uiToast';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { BrewUsageStore } from '../../brews/brew-usage.store';
import { DeleteChoice } from '../../delete-flow';
import { ChangeBackup } from '../../settings/change-backup';
import { AccessoryBrews } from '../accessory-action-rules';
import { AccessoryActionRunner } from '../accessory-action-runner';

/** With the real collections, on a database in memory. */
describe('AccessoryActionRunner', () => {
  const BASKET = { uuid: 'basket', name: 'Basket' };
  let db: MemoryDatabase;
  let runner: AccessoryActionRunner;
  let steps: string[];
  let undo: boolean;
  let ask: jasmine.Spy<(brews: AccessoryBrews) => Promise<DeleteChoice>>;

  const brew = (uuid: string, fields: Record<string, unknown>) => ({
    config: { uuid, unix_timestamp: 1 },
    ...fields,
  });
  const stored = (key: string, uuid: string) =>
    db.entry<{ config: { uuid: string }; finished?: boolean }>(key, uuid);
  const filters = () => {
    const { brew_filter } = db.entries<Settings>('SETTINGS')[0];
    return [brew_filter.OPEN, brew_filter.ARCHIVED].map(
      (filter) => filter.method_of_preparation_tools,
    );
  };

  async function start(
    brews: unknown[],
    tool_uuids: string[] = [],
    shown = true,
  ) {
    const settings = new Settings();
    settings.config.uuid = 'settings';
    settings.show_accessory_section = shown;
    settings.brew_filter.OPEN.method_of_preparation_tools = ['basket', 'own'];
    settings.brew_filter.ARCHIVED.method_of_preparation_tools = ['basket'];
    db.values.set('SETTINGS', [JSON.parse(JSON.stringify(settings))]);
    db.values.set('ACCESSORY', [
      { name: 'Basket', tool_uuids, config: { uuid: 'basket' } },
    ]);
    db.values.set('BREWS', brews);
    await TestBed.inject(UISettingsStorage).initializeStorage();
    await TestBed.inject(UIAccessoryStorage).initializeStorage();
    await TestBed.inject(UIBrewStorage).initializeStorage();
    runner = TestBed.inject(AccessoryActionRunner);
    await settled();
    db.set.calls.reset();
  }

  async function settled(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve));
  }

  beforeEach(() => {
    steps = [];
    undo = false;
    ask = jasmine
      .createSpy<(brews: AccessoryBrews) => Promise<DeleteChoice>>('ask')
      .and.resolveTo('delete');
    db = new MemoryDatabase();
    TestBed.configureTestingModule({
      providers: [
        ...db.providers(),
        {
          provide: ChangeBackup,
          useValue: {
            backupBeforeChange: () => {
              steps.push('backup');
              return Promise.resolve(true);
            },
          },
        },
        {
          provide: UIToast,
          useValue: {
            showUndoToast: (key: string, params: { name: string }) => {
              steps.push(`undo offered ${key} ${params.name}`);
              return Promise.resolve(undo);
            },
            announceUndone: () => steps.push('undone said'),
          },
        },
        {
          provide: UIAlert,
          useValue: {
            showConfirm: (key: string) => {
              steps.push(`asked ${key}`);
              return Promise.resolve('YES');
            },
            showMessage: (key: string) => {
              steps.push(`message ${key}`);
              return Promise.resolve();
            },
            withLoadingSpinner: (action: () => Promise<unknown>) => action(),
          },
        },
        { provide: UIExportImportHelper, useValue: {} },
        { provide: UIAnalytics, useValue: {} },
      ],
    });
  });

  it('archives one, takes it out of the brew filters and offers to take it back', async () => {
    await start([]);
    undo = true;

    expect(await runner.archive(BASKET)).toBeTrue();
    expect(filters()).toEqual([['own'], []]);
    await settled();

    expect(steps).toEqual([
      'undo offered ACCESSORY.ARCHIVED_UNDO Basket',
      'undone said',
    ]);
    expect(stored('ACCESSORY', 'basket').finished).toBeFalse();
  });

  it('deletes one without brews after the plain question and a backup', async () => {
    await start([]);

    expect(await runner.delete(BASKET, ask)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(steps).toEqual([
      'asked DELETE_NAMED_QUESTION',
      'backup',
      'undo offered ACCESSORY.DELETED_UNDO Basket',
    ]);
    expect(db.uuids('ACCESSORY')).toEqual([]);
    expect(filters()).toEqual([['own'], []]);
  });

  it('asks with the brews that lose it and those that keep their tool, together the count of the card', async () => {
    await start(
      [
        brew('named', { accessories: ['basket'] }),
        brew('both', {
          accessories: ['basket'],
          method_of_preparation_tools: ['tool'],
        }),
        brew('taken', { method_of_preparation_tools: ['tool', 'tool-2'] }),
        brew('other', { method_of_preparation_tools: ['own'] }),
      ],
      ['tool', 'tool-2'],
    );
    const card = TestBed.inject(BrewUsageStore).byAccessory().get('basket');

    expect(await runner.delete(BASKET, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledOnceWith({ named: 2, taken: 1 });
    expect(card?.brews).toBe(3);
    expect(JSON.stringify(db.entries('BREWS'))).not.toContain('accessories');
    expect(stored('BREWS', 'taken')).toEqual(
      brew('taken', { method_of_preparation_tools: ['tool', 'tool-2'] }),
    );
  });

  it('explains the count also when every brew keeps it as a tool, and changes none', async () => {
    const brews = [brew('taken', { method_of_preparation_tools: ['tool'] })];
    await start(brews, ['tool']);

    expect(await runner.delete(BASKET, ask)).toBe('deleted');

    expect(ask).toHaveBeenCalledOnceWith({ named: 0, taken: 1 });
    expect(steps[0]).toBe('backup');
    expect(db.writes('BREWS')).toBe(0);
    expect(db.uuids('ACCESSORY')).toEqual([]);
  });

  it('asks the plain question for such a one while the section is off', async () => {
    await start(
      [brew('taken', { method_of_preparation_tools: ['tool'] })],
      ['tool'],
      false,
    );

    expect(await runner.delete(BASKET, ask)).toBe('deleted');

    expect(ask).not.toHaveBeenCalled();
    expect(steps[0]).toBe('asked DELETE_NAMED_QUESTION');
  });

  it('writes nothing when the sheet is closed or Undo chosen', async () => {
    await start([brew('named', { accessories: ['basket'] })]);
    ask.and.resolveTo(undefined);
    expect(await runner.delete(BASKET, ask)).toBe('cancelled');

    ask.and.resolveTo('delete');
    undo = true;
    expect(await runner.delete(BASKET, ask)).toBe('undone');

    expect(db.set).not.toHaveBeenCalled();
    expect(db.uuids('ACCESSORY')).toEqual(['basket']);
  });
});

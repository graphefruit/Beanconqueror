import { TestBed } from '@angular/core/testing';

import { BluetoothTypes, ScaleType } from '../../../classes/devices';
import { Settings } from '../../../classes/settings/settings';
import { ISettings } from '../../../interfaces/settings/iSettings';
import { UISettingsStorage } from '../../../services/uiSettingsStorage';
import { MemoryDatabase } from '../../../test-utils/memory-database';
import { SettingsCommands } from '../settings-commands';
import { SettingsStore } from '../settings.store';

describe('SettingsCommands', () => {
  let db: MemoryDatabase;
  let legacy: UISettingsStorage;
  let commands: SettingsCommands;

  const stored = () => (db.values.get('SETTINGS') as ISettings[])[0];

  beforeEach(async () => {
    db = new MemoryDatabase();
    TestBed.configureTestingModule({ providers: db.providers() });
    db.values.set('SETTINGS', [
      JSON.parse(JSON.stringify(new Settings())) as ISettings,
    ]);
    legacy = TestBed.inject(UISettingsStorage);
    await legacy.initializeStorage();
    commands = TestBed.inject(SettingsCommands);
    await legacy.storageReady();
  });

  it('stores a connected device as the one in use and notes it in one write', async () => {
    const saved = await commands.connected(
      { scale_id: 'AA', scale_type: ScaleType.LUNAR },
      {
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: 'AA',
        name: 'LUNAR-1',
        platform: 'android',
      },
      1_800_000_000,
    );

    expect(saved).toBeTrue();
    expect(stored().scale_id).toBe('AA');
    expect(stored().known_bluetooth_devices).toEqual([
      {
        kind: BluetoothTypes.SCALE,
        type: ScaleType.LUNAR,
        id: 'AA',
        name: 'LUNAR-1',
        label: '',
        last_connected: 1_800_000_000,
        platform: 'android',
      },
    ]);
  });

  it('stores a nested change in the settings legacy code holds', async () => {
    const graph = legacy.getSettings().graph.FILTER;

    const saved = await commands.change({
      graph: { FILTER: { weight: false } },
    });

    expect(saved).toBeTrue();
    expect(graph.weight).toBeFalse();
    expect(stored().graph.FILTER.weight).toBeFalse();
    expect(stored().graph.FILTER.calc_flow).toBeTrue();
    expect(TestBed.inject(SettingsStore).settings().graph.FILTER.weight).toBe(
      false,
    );
  });

  it('empties the brew and bean filters in one write', async () => {
    legacy.getSettings().brew_filter.OPEN.mill = ['m1'];
    legacy.getSettings().bean_filter.FROZEN.favourite = true;
    await legacy.saveSettings(legacy.getSettings());

    expect(await commands.resetFilters()).toBeTrue();

    expect(stored().brew_filter.OPEN.mill).toEqual([]);
    expect(stored().bean_filter.FROZEN.favourite).toBeFalse();
  });

  it('lets the brew filters name the grinder others were merged into', async () => {
    legacy.getSettings().brew_filter.OPEN.mill = ['ssp', 'niche'];
    legacy.getSettings().brew_filter.ARCHIVED.mill = ['ssp', 'df64'];
    await legacy.saveSettings(legacy.getSettings());

    expect(
      await commands.mergeMillFilters(new Set(['ssp']), 'df64'),
    ).toBeTrue();

    expect(stored().brew_filter.OPEN.mill).toEqual(['df64', 'niche']);
    expect(stored().brew_filter.ARCHIVED.mill).toEqual(['df64']);
  });

  it('takes a water out of the brew filters and keeps the rest of them', async () => {
    legacy.getSettings().brew_filter.OPEN.water = ['tap', 'bottled'];
    legacy.getSettings().brew_filter.OPEN.favourite = true;
    legacy.getSettings().brew_filter.ARCHIVED.water = ['tap'];
    legacy.getSettings().bean_filter.FROZEN.favourite = true;
    await legacy.saveSettings(legacy.getSettings());

    expect(await commands.forgetWater('tap')).toBeTrue();

    expect(stored().brew_filter.OPEN.water).toEqual(['bottled']);
    expect(stored().brew_filter.OPEN.favourite).toBeTrue();
    expect(stored().brew_filter.ARCHIVED.water).toEqual([]);
    expect(stored().bean_filter.FROZEN.favourite).toBeTrue();
  });

  it('takes a shared accessory out of the tools of the brew filters', async () => {
    const filters = legacy.getSettings().brew_filter;
    filters.OPEN.method_of_preparation_tools = ['basket', 'own'];
    filters.OPEN.water = ['basket'];
    filters.ARCHIVED.method_of_preparation_tools = null;
    await legacy.saveSettings(legacy.getSettings());

    expect(await commands.forgetAccessory('basket')).toBeTrue();

    expect(stored().brew_filter.OPEN.method_of_preparation_tools).toEqual([
      'own',
    ]);
    expect(stored().brew_filter.OPEN.water).toEqual(['basket']);
    expect(stored().brew_filter.ARCHIVED.method_of_preparation_tools).toEqual(
      [],
    );
  });

  it('stores the filters that follow from a new highest rating', async () => {
    legacy.getSettings().brew_filter.OPEN.favourite = true;

    await commands.change({ brew_rating: 20 });

    expect(stored().brew_rating).toBe(20);
    expect(stored().brew_filter.OPEN.favourite).toBeFalse();
    expect(stored().brew_filter.OPEN.rating.upper).toBe(20);
  });

  it('keeps the settings when they cannot be saved', async () => {
    db.failingWrites.add('SETTINGS');

    const saved = await commands.change({ wake_lock: true });

    expect(saved).toBeFalse();
    expect(legacy.getSettings().wake_lock).toBeFalse();
    expect(TestBed.inject(SettingsStore).settings().wake_lock).toBeFalse();
  });

  it('stores the settings repaired after an import in the settings legacy code holds', async () => {
    const settings = legacy.getSettings();
    settings.brew_rating_steps = null;
    settings.brew_filter.OPEN.favourite = true;

    expect(await commands.repairAfterImport()).toBeTrue();

    expect(settings.brew_rating_steps).toBe(1);
    expect(settings.brew_filter.OPEN.favourite).toBeFalse();
    expect(stored().brew_rating_steps).toBe(1);
    expect(stored().brew_filter.OPEN.favourite).toBeFalse();
  });
});

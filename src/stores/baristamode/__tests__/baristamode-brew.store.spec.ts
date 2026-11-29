import { TestBed } from '@angular/core/testing';

import BaristamodeBrew from '../../../classes/brew/baristamodeBrew';
import { UIBaristamodeBrewStorage } from '../../../services/uiBaristamodeBrewStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import {
  flowProfileInUse,
  hasFlowData,
  shotsNewestFirst,
} from '../baristamode-brew-rules';
import {
  BaristamodeBrewStore,
  ingestShot,
  toLegacyShot,
} from '../baristamode-brew.store';

describe('ingestShot', () => {
  it('fills in what an older stored shot does not have, like the shot storage', () => {
    const older = {
      pressure_profile: 'P1',
      config: { uuid: 'a', unix_timestamp: 1 },
    };

    const shot = ingestShot(JSON.stringify(older));

    expect(shot).not.toBeInstanceOf(BaristamodeBrew);
    expect(shot.pressure_profile).toBe('P1');
    expect(shot.config).toEqual({ uuid: 'a', unix_timestamp: 1 });
    expect(shot.water_volume_intake).toBe(0);
    expect(shot.brew_beverage_quantity_type).toBe('GR');
    expect(shot.customInformation.visualizer_id).toBe('');
  });
});

describe('toLegacyShot', () => {
  it('hands legacy code a shot it can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestShot(JSON.stringify({ brew_time: 25, config: { uuid: 'a' } })),
    );

    const shot = toLegacyShot(entry);
    shot.customInformation.visualizer_id = 'v1';

    expect(shot).toBeInstanceOf(BaristamodeBrew);
    expect(shot.brew_time).toBe(25);
    expect(entry.customInformation.visualizer_id).toBe('');
  });
});

describe('shotsNewestFirst', () => {
  it('sorts a copy newest first and keeps the stored order of equal times', () => {
    const stored = [
      { name: 'old', config: { unix_timestamp: 1 } },
      { name: 'new', config: { unix_timestamp: 3 } },
      { name: 'same-a', config: { unix_timestamp: 2 } },
      { name: 'same-b', config: { unix_timestamp: 2 } },
    ];

    const sorted = shotsNewestFirst(stored);

    expect(sorted.map((shot) => shot.name)).toEqual([
      'new',
      'same-a',
      'same-b',
      'old',
    ]);
    expect(stored[0].name).toBe('old');
  });
});

describe('BaristamodeBrewStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIBaristamodeBrewStorage, useValue: source }],
    });
  });

  it('reads the stored shots and follows a shot saved by legacy code', async () => {
    const store = TestBed.inject(BaristamodeBrewStore);
    await source.load([{ brew_time: 20, config: { uuid: 's1' } }]);

    expect(store.entries().map((shot) => shot.brew_time)).toEqual([20]);

    source.change([
      ...source.entries,
      { brew_time: 30, config: { uuid: 's2' } },
    ]);
    expect(store.entries().map((shot) => shot.brew_time)).toEqual([20, 30]);
  });

  it('saves a change as a shot', async () => {
    const store = TestBed.inject(BaristamodeBrewStore);
    await source.load([{ brew_time: 20, config: { uuid: 's1' } }]);

    const saved = await store.update('s1', (shot) => {
      shot.customInformation.visualizer_id = 'v1';
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].customInformation.visualizer_id).toBe('v1');
  });
});

describe('hasFlowData', () => {
  it('is true once weight, pressure or temperature was recorded', () => {
    const none = { weight: [], pressureFlow: [], temperatureFlow: [] };

    expect(hasFlowData(none)).toBeFalse();
    expect(hasFlowData({ ...none, weight: [1] })).toBeTrue();
    expect(hasFlowData({ ...none, pressureFlow: [1] })).toBeTrue();
    expect(hasFlowData({ ...none, temperatureFlow: [1] })).toBeTrue();
  });
});

describe('flowProfileInUse', () => {
  it('tells whether a shot still points to the file', () => {
    const shots = [
      { flow_profile: '' },
      { flow_profile: 'baristamode/a.json' },
    ];

    expect(flowProfileInUse(shots, 'baristamode/a.json')).toBeTrue();
    expect(flowProfileInUse(shots, 'baristamode/b.json')).toBeFalse();
  });
});

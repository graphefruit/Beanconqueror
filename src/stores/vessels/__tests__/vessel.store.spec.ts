import { EnvironmentInjector } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { Brew, BrewInstanceHelper } from '../../../classes/brew/brew';
import { Vessel } from '../../../classes/vessel/vessel';
import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { FakeStoreSource } from '../../core/__tests__/fake-store-source';
import {
  ingestVessel,
  provideVesselLookup,
  toStoredVessel,
  VesselStore,
} from '../vessel.store';

describe('ingestVessel', () => {
  it('fills in what a stored vessel does not have, as plain data', () => {
    const vessel = ingestVessel(
      JSON.stringify({ name: 'Carafe', config: { uuid: 'v1' } }),
    );

    expect(vessel).not.toBeInstanceOf(Vessel);
    expect(vessel.name).toBe('Carafe');
    expect(vessel.weight).toBe(0);
    expect(vessel.finished).toBeFalse();
    expect(vessel.sort_index).toBe(0);
  });
});

describe('toStoredVessel', () => {
  it('hands out a vessel that can change without changing the entry', () => {
    const entry = Object.freeze(
      ingestVessel(JSON.stringify({ name: 'Cup', weight: 120 })),
    );

    const vessel = toStoredVessel(entry);
    vessel.weight = 130;

    expect(vessel).toBeInstanceOf(Vessel);
    expect(entry.weight).toBe(120);
  });
});

describe('VesselStore', () => {
  let source: FakeStoreSource;

  beforeEach(() => {
    source = new FakeStoreSource();
    TestBed.configureTestingModule({
      providers: [{ provide: UIVesselStorage, useValue: source }],
    });
  });

  it('reads the stored vessels and saves a change', async () => {
    const store = TestBed.inject(VesselStore);
    await source.load([{ name: 'Cup', weight: 120, config: { uuid: 'v1' } }]);

    expect(store.entries().map((vessel) => vessel.name)).toEqual(['Cup']);

    const saved = await store.update('v1', (vessel) => {
      vessel.finished = true;
    });

    expect(saved).toBeTrue();
    expect(store.entries()[0].finished).toBeTrue();
  });
});

describe('provideVesselLookup', () => {
  const readVessel = BrewInstanceHelper.readVessel;

  afterEach(() => {
    BrewInstanceHelper.readVessel = readVessel;
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  it('lets the brews resolve their stored vessel from the app start on', () => {
    const vessels: Record<string, unknown> = {
      v1: { name: 'Carafe', weight: 300, config: { uuid: 'v1' } },
    };
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIVesselStorage,
          useValue: { getByUUID: (_uuid: string) => vessels[_uuid] },
        },
        provideVesselLookup(),
      ],
    });
    BrewInstanceHelper.setEntryAmountBackToZero();

    // The environment initializers run when the app's injector is created,
    // before the first component.
    TestBed.inject(EnvironmentInjector);
    const brew = new Brew();
    brew.vessel = 'v1';

    expect(brew.getVessel()?.name).toBe('Carafe');
    brew.vessel = 'gone';
    expect(brew.getVessel()).toBeUndefined();
  });
});

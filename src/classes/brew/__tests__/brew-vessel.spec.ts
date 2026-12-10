import { Subject } from 'rxjs';

import { UIVesselStorage } from '../../../services/uiVesselStorage';
import { hasLegacyVessel } from '../../../stores/vessels/vessel-migration-rules';
import type { StorageClass } from '../../storageClass';
import { Brew, BrewInstanceHelper } from '../brew';

/** Stands in for the vessel storage the brews resolve their vessel with. */
function storeVessels(_vessels: Record<string, unknown>) {
  const events = new Subject<unknown>();
  const storage = {
    getByUUID: jasmine
      .createSpy('getByUUID')
      .and.callFake((_uuid: string) => _vessels[_uuid]),
    attachOnEvent: () => events.asObservable(),
  };
  UIVesselStorage.instance = storage as unknown as UIVesselStorage;
  return { storage, events };
}

describe('Brew.getVessel', () => {
  let previous: UIVesselStorage | undefined;

  beforeEach(() => {
    previous = UIVesselStorage.instance;
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  afterEach(() => {
    UIVesselStorage.instance = previous;
    BrewInstanceHelper.setEntryAmountBackToZero();
  });

  function brewWith(_vessel: string): Brew {
    const brew = new Brew();
    brew.vessel = _vessel;
    return brew;
  }

  it('resolves the stored vessel by its uuid', () => {
    storeVessels({
      v1: { name: 'Carafe', weight: 300, config: { uuid: 'v1' } },
    });

    const vessel = brewWith('v1').getVessel();

    expect(vessel?.name).toBe('Carafe');
    expect(vessel?.weight).toBe(300);
  });

  it('holds its vessel as a uuid only, so no new brew needs the data update', () => {
    // Every brew made in the app (form, repeat, shared link, shot or
    // Visualizer import) starts as a new Brew.
    const brew = JSON.parse(JSON.stringify(new Brew()));

    expect(brew.vessel).toBe('');
    expect(hasLegacyVessel(brew)).toBeFalse();
  });

  it('has none without a vessel or when it is gone', () => {
    storeVessels({});

    expect(new Brew().getVessel()).toBeUndefined();
    expect(brewWith('gone').getVessel()).toBeUndefined();
  });

  it('reads a vessel once for all brews until it changes', () => {
    const vessels: Record<string, unknown> = {
      v1: { name: 'Carafe', weight: 300, config: { uuid: 'v1' } },
    };
    const { storage, events } = storeVessels(vessels);
    const subscriptions = BrewInstanceHelper.forgetOnChange({
      vessels: storage as unknown as StorageClass,
    } as Parameters<typeof BrewInstanceHelper.forgetOnChange>[0]);

    brewWith('v1').getVessel();
    brewWith('v1').getVessel();
    expect(storage.getByUUID).toHaveBeenCalledTimes(1);

    vessels.v1 = { name: 'Carafe', weight: 310, config: { uuid: 'v1' } };
    events.next({ type: 'UPDATE', uuids: ['v1'] });

    expect(brewWith('v1').getVessel()?.weight).toBe(310);
    subscriptions.forEach((_subscription) => _subscription.unsubscribe());
  });
});

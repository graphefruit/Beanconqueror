import {
  EnvironmentProviders,
  inject,
  provideEnvironmentInitializer,
  Service,
} from '@angular/core';

import { BrewInstanceHelper } from '../../classes/brew/brew';
import { Vessel } from '../../classes/vessel/vessel';
import { IVessel } from '../../interfaces/vessel/iVessel';
import { UILog } from '../../services/uiLog';
import { UIVesselStorage } from '../../services/uiVesselStorage';
import { CollectionStore } from '../core/collection-store';
import { DeepReadonly, toPlainData } from '../core/read-only';
import { StoreHub } from '../core/store-hub';

/**
 * The stored vessels for new code, as read-only plain data. Created with its
 * first use, not at app start.
 */
@Service()
export class VesselStore extends CollectionStore<IVessel> {
  public constructor() {
    super(
      inject(UIVesselStorage),
      ingestVessel,
      inject(UILog),
      toStoredVessel,
      inject(StoreHub),
    );
  }
}

/** Fills in what an older entry does not have; the result is plain data. */
export function ingestVessel(json: string): IVessel {
  const vessel = new Vessel();
  vessel.initializeByObject(JSON.parse(json) as IVessel);
  return toPlainData<IVessel>(vessel);
}

/** A deep copy of a store entry as a `Vessel`, the form it is saved in. */
export function toStoredVessel(entry: DeepReadonly<IVessel>): Vessel {
  const vessel = new Vessel();
  vessel.initializeByObject(JSON.parse(JSON.stringify(entry)) as IVessel);
  return vessel;
}

/**
 * Lets the brews resolve their vessel, which they do without injection.
 * Runs before the first view, so no brew is shown without it.
 */
export function provideVesselLookup(): EnvironmentProviders {
  return provideEnvironmentInitializer(() => {
    const storage = inject(UIVesselStorage);
    BrewInstanceHelper.readVessel = (_uuid) =>
      storage.getByUUID(_uuid) as IVessel | undefined;
  });
}

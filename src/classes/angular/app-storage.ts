import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';

import { Drivers, Storage } from '@ionic/storage';

/**
 * The database every install has used since the start. Name, the default
 * store name (_ionickv) and the driver order must never change: a different
 * one opens an empty database and the user's data looks lost.
 */
export function provideAppStorage(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: Storage,
      useFactory: () =>
        new Storage({
          name: '__baristaDB',
          driverOrder: [Drivers.IndexedDB, Drivers.LocalStorage],
        }),
    },
  ]);
}

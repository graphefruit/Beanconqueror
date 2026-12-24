import { EnvironmentProviders, makeEnvironmentProviders } from '@angular/core';

import { Drivers, Storage } from '@ionic/storage';

/**
 * The database every install has used since the start. Name, the default
 * store name (_ionickv) and the driver must never change: a different one
 * opens an empty database and the user's data looks lost.
 *
 * A single driver: when the database cannot be opened, the library moves on
 * to a second one without an error, and the app would go on with another,
 * empty or outdated store. With one driver every read and write is refused
 * instead, and the start asks the user what to do. A web view without
 * IndexedDB (iOS in Lockdown Mode) keeps the data in localStorage.
 */
export function provideAppStorage(): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: Storage,
      useFactory: () =>
        new Storage({
          name: '__baristaDB',
          driverOrder: [
            window.indexedDB ? Drivers.IndexedDB : Drivers.LocalStorage,
          ],
        }),
    },
  ]);
}

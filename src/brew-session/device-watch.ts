import type { Subscription } from 'rxjs';

import type { BrewMode } from './brew-modes';
import type { AppOfBrew, BrewParts } from './brew-parts';
import { CupWatch } from './cup-watch';
import { ScaleButtons, type BrewAtScale } from './scale-buttons';
import type { Sensor } from './sensor-links';

/** A device of the app has connected (`came`), or its connection is gone. */
export interface DeviceChange {
  readonly device: 'scale' | Sensor;
  readonly came: boolean;
}

export interface DeviceWatchOptions {
  readonly app: Pick<AppOfBrew, 'deviceChanges$' | 'log' | 'logError'>;
  readonly brew: BrewAtScale & { readonly mode: BrewMode };
  /** The brew goes by it, in the same pass. Not told of a scale that it does not use. */
  readonly followed: (change: DeviceChange) => void;
}

/**
 * What the devices do to an open brew by themselves, and somebody at its scale. They can come and go
 * from its opening on, also while it waits for its machine or the scale is set back.
 */
export class DeviceWatch {
  private readonly cupWatch: CupWatch | undefined;
  private readonly hears: Subscription;

  constructor(
    private readonly parts: Pick<
      BrewParts,
      | 'brewSources'
      | 'clock'
      | 'measuredValues'
      | 'readingPath'
      | 'scaleLink'
      | 'sensorLinks'
      | 'sources'
    >,
    private readonly options: DeviceWatchOptions,
  ) {
    const { app, brew } = options;
    // Before all others that read the weight, see there.
    this.cupWatch = brew.mode.cup.taresNewOne ? new CupWatch(parts) : undefined;
    new ScaleButtons(parts, brew, app.logError);
    this.hears = app.deviceChanges$.subscribe((change) =>
      brew.progress.pass(() => this.follow(change)),
    );
  }

  public dispose(): void {
    this.hears.unsubscribe();
  }

  private follow(change: DeviceChange): void {
    const { brewSources, readingPath, sensorLinks } = this.parts;
    const { came, device } = change;
    brewSources.follow();
    readingPath.followDevices();
    if (device !== 'scale') {
      if (came) {
        void sensorLinks.connected(device);
      } else {
        sensorLinks.disconnected(device);
      }
    } else if (!came) {
      this.scaleGoes();
    } else if (!this.scaleComes()) {
      return;
    }
    this.options.followed(change);
  }

  /** It is left as it is: the coffee can be on it already. Returns whether the brew uses it. */
  private scaleComes(): boolean {
    const { clock, readingPath, scaleLink } = this.parts;
    this.cupWatch?.forget();
    scaleLink.followScale();
    if (!scaleLink.readsConnected()) {
      this.options.app.log(
        'Brew - A scale other than the one of the recording connected, it is not used',
      );
      return false;
    }
    readingPath.stopRecording();
    if (clock.status().running) {
      readingPath.recordScale();
    } else {
      readingPath.showScale();
    }
    return true;
  }

  private scaleGoes(): void {
    const { measuredValues, readingPath, scaleLink } = this.parts;
    scaleLink.followScale();
    readingPath.leaveScale();
    readingPath.takeLastAmount();
    // No reading follows with which a view would hear of it.
    measuredValues.tell();
  }
}

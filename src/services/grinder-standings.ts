import { computed, inject, Injector, Service } from '@angular/core';

import { IMill } from '../interfaces/mill/iMill';
import { DeepReadonly } from '../stores/core/read-only';
import { DeviceState, problemOf } from '../stores/devices/device-state';
import {
  GrinderStanding,
  grinderStanding,
} from '../stores/mills/grinder-link-rules';
import {
  GrinderOffer,
  grinderOffer,
  STANDING_TEXTS,
} from '../stores/mills/grinder-view-rules';
import type { SearchBlocked } from '../stores/settings/search-blocked-rules';
import { GrinderConnection } from './coffeeBluetoothDevices/grinder-connection';
import { SearchAccess } from './search-access.service';

/** How the Bluetooth grinder of a mill stands; the texts are keys. */
export interface ToldStanding {
  readonly standing: GrinderStanding;
  readonly word: string;
  readonly said: string;
  /** What of the phone keeps it from being searched. */
  readonly blocked?: SearchBlocked;
}

/** How a mill stands to its own Bluetooth grinder, the same wherever it is shown, and the way to connect it. */
@Service()
export class GrinderStandings {
  private readonly devices = inject(DeviceState);
  /** What only a search needs is made then: this one is there with each list of mills. */
  private readonly injector = inject(Injector);

  /** The grinder that is connected, whichever mill it belongs to. */
  public readonly connected = computed(() => {
    const device = this.devices.grinder();
    return device
      ? { id: device.device_id, name: device.device_name }
      : undefined;
  });

  public of(
    mill: Pick<DeepReadonly<IMill>, 'connectedMillDevice' | 'finished'>,
  ): ToldStanding {
    const search = this.devices.grinderSearch();
    const standing = grinderStanding(mill, this.connected(), search);
    if (standing !== 'bluetooth-off' && standing !== 'permission') {
      return { standing, ...STANDING_TEXTS[standing] };
    }
    const problem = search && problemOf(search);
    const blocked = problem && this.injector.get(SearchAccess).told(problem);
    const { word, said } = blocked ?? STANDING_TEXTS.away;
    return { standing, word, said, blocked };
  }

  /** Connects the one that is stored with the mill, after asking for what the search needs. */
  public async connect(mill: string): Promise<void> {
    await this.injector.get(SearchAccess).ask();
    await this.injector.get(GrinderConnection).connect(mill);
  }

  /** What the mill shows of it and offers. */
  public offerOf(mill: DeepReadonly<IMill>): GrinderOffer {
    return grinderOffer(mill, this.of(mill).standing);
  }
}

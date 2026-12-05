import { HttpClient } from '@angular/common/http';
import {
  DestroyRef,
  inject,
  Service,
  Signal,
  signal,
  WritableSignal,
} from '@angular/core';

import {
  makePreparationDevice,
  PreparationDeviceType,
} from '../../classes/preparationDevice';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { YoumodUploadOptions } from '../../classes/preparationDevice/sanremo/youmod-channel';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../stores/preparations/preparation.store';
import { SanremoProfile } from '../../stores/sanremo/profile-codec';

/** A Sanremo YOU as the profile screens need it. */
export interface SanremoMachine {
  /** The custom firmware has reported itself on this connection. */
  readonly detected: Signal<boolean>;
  /** Sent, never confirmed: rejects on a refusal, a timeout or an abort. */
  upload(
    profile: SanremoProfile,
    slot: number,
    options: YoumodUploadOptions,
  ): Promise<void>;
}

interface Session {
  readonly device: SanremoYOUDevice;
  readonly detected: WritableSignal<boolean>;
  readonly timer: ReturnType<typeof setInterval>;
  users: number;
}

/** How often the screens look whether the custom firmware has reported. */
const DETECTION_POLL_MS = 1000;

/**
 * The Sanremo YOU of a preparation method while a profile screen is open:
 * one connection for all of them, closed when the last one goes. The
 * firmware tells itself only through the telemetry of that connection.
 */
@Service()
export class SanremoMachines {
  private readonly preparations = inject(PreparationStore);
  private readonly httpClient = inject(HttpClient);
  private readonly sessions = new Map<string, Session>();

  /** Undefined when the method has no Sanremo YOU with an address. */
  public use(uuid: string, destroyRef: DestroyRef): SanremoMachine | undefined {
    const session = this.sessions.get(uuid) ?? this.open(uuid);
    if (!session) {
      return undefined;
    }
    session.users++;
    destroyRef.onDestroy(() => this.release(uuid, session));
    return {
      detected: session.detected.asReadonly(),
      upload: (profile, slot, options) =>
        session.device.uploadYoumodProfile(profile, slot, options),
    };
  }

  private open(uuid: string): Session | undefined {
    const stored = this.preparations
      .entries()
      .find((entry) => entry.config.uuid === uuid);
    const connection = stored?.connectedPreparationDevice;
    if (
      connection?.type !== PreparationDeviceType.SANREMO_YOU ||
      !connection.url
    ) {
      return undefined;
    }
    const device = makePreparationDevice(
      PreparationDeviceType.SANREMO_YOU,
      this.httpClient,
      toLegacyPreparation(stored),
    ) as SanremoYOUDevice;
    const detected = signal(device.isYoumodDetected());
    const session: Session = {
      device,
      detected,
      users: 0,
      timer: setInterval(
        () => detected.set(device.isYoumodDetected()),
        DETECTION_POLL_MS,
      ),
    };
    this.sessions.set(uuid, session);
    // A machine that is off or away is no error here: it is just not detected.
    device.connectToSocket().catch(() => false);
    return session;
  }

  private release(uuid: string, session: Session): void {
    session.users--;
    if (session.users > 0 || this.sessions.get(uuid) !== session) {
      return;
    }
    clearInterval(session.timer);
    session.device.disconnectSocket();
    this.sessions.delete(uuid);
  }
}

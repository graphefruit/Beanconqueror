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
import { SanremoScheduler } from '../../classes/preparationDevice/sanremo/sanremo-api';
import { SanremoYOUDevice } from '../../classes/preparationDevice/sanremo/sanremoYOUDevice';
import { YoumodUploadOptions } from '../../classes/preparationDevice/sanremo/youmod-channel';
import {
  YOUMOD_NOT_SEEN,
  YoumodState,
} from '../../classes/preparationDevice/sanremo/youmod-telemetry';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  PreparationStore,
  toLegacyPreparation,
} from '../../stores/preparations/preparation.store';
import { SanremoProfile } from '../../stores/sanremo/profile-codec';
import {
  SanremoTelemetry,
  sanremoTelemetry,
} from '../../stores/sanremo/sanremo-machine-rules';

/** A Sanremo YOU as the profile screens need it. */
export interface SanremoMachine {
  /** The custom firmware has reported itself on this connection. */
  readonly detected: Signal<boolean>;
  /** What YOUmod last reported; nothing on the standard firmware. */
  readonly youmod: Signal<YoumodState>;
  /** The latest socket status; undefined until one came. */
  readonly telemetry: Signal<SanremoTelemetry | undefined>;
  /** The machine page reads and sets temperatures, scheduler and care on it. */
  readonly device: SanremoYOUDevice;
  /** As last read; the machine page and the schedule page share it. */
  readonly scheduler: Signal<SanremoScheduler | undefined>;
  /** Reads the scheduler again; rejects when the machine does not answer. */
  readScheduler(): Promise<void>;
  /** Gives the machine back before the screen ends, as for a new address. */
  release(): void;
  /** Sent, never confirmed: rejects on a refusal, a timeout or an abort. */
  upload(
    profile: SanremoProfile,
    slot: number,
    options: YoumodUploadOptions,
  ): Promise<void>;
}

interface Session {
  /** The address it connected to; a new one needs a new connection. */
  readonly url: string;
  readonly device: SanremoYOUDevice;
  /** Opened here, so closed here; a lent device stays with its holder. */
  readonly owned: boolean;
  readonly detected: WritableSignal<boolean>;
  readonly youmod: WritableSignal<YoumodState>;
  readonly telemetry: WritableSignal<SanremoTelemetry | undefined>;
  readonly scheduler: WritableSignal<SanremoScheduler | undefined>;
  readonly timer: ReturnType<typeof setInterval>;
  users: number;
}

/** How often the screens look at what the socket has reported. */
const DETECTION_POLL_MS = 1000;

/**
 * The Sanremo YOU of a preparation method while a profile screen is open:
 * one connection for all of them, closed when the last one goes. The
 * firmware tells itself only through the telemetry of that connection. A
 * machine the brew holds open is used instead of a second connection.
 */
@Service()
export class SanremoMachines {
  private readonly preparations = inject(PreparationStore);
  private readonly httpClient = inject(HttpClient);
  private readonly sessions = new Map<string, Session>();
  private readonly lent = new Map<string, SanremoYOUDevice>();

  /**
   * The brew lends its connected machine while it holds it; the screens
   * opened meanwhile use it. Returns the call that gives it back.
   */
  public lend(uuid: string, device: SanremoYOUDevice): () => void {
    this.lent.set(uuid, device);
    return () => {
      if (this.lent.get(uuid) === device) {
        this.lent.delete(uuid);
      }
    };
  }

  /** Undefined when the method has no Sanremo YOU with an address. */
  public use(uuid: string, destroyRef: DestroyRef): SanremoMachine | undefined {
    const stored = this.preparations
      .entries()
      .find((entry) => entry.config.uuid === uuid);
    const url = stored?.connectedPreparationDevice.url;
    if (
      stored?.connectedPreparationDevice.type !==
        PreparationDeviceType.SANREMO_YOU ||
      !url
    ) {
      return undefined;
    }
    const known = this.sessions.get(uuid);
    // The old connection stays with its screens until they give it back.
    const session = known?.url === url ? known : this.open(uuid, stored);
    session.users++;
    let given = false;
    const release = () => {
      if (!given) {
        given = true;
        this.release(uuid, session);
      }
    };
    destroyRef.onDestroy(release);
    return {
      detected: session.detected.asReadonly(),
      youmod: session.youmod.asReadonly(),
      telemetry: session.telemetry.asReadonly(),
      device: session.device,
      scheduler: session.scheduler.asReadonly(),
      readScheduler: async () =>
        session.scheduler.set(await session.device.getScheduler()),
      release,
      upload: (profile, slot, options) =>
        session.device.uploadYoumodProfile(profile, slot, options),
    };
  }

  private open(uuid: string, stored: DeepReadonly<IPreparation>): Session {
    const url = stored.connectedPreparationDevice.url;
    // A brew opened before a new address was found still holds the old one.
    const lent = this.lent.get(uuid);
    const borrowed = lent?.getConnectionURL() === url ? lent : undefined;
    const device =
      borrowed ??
      (makePreparationDevice(
        PreparationDeviceType.SANREMO_YOU,
        this.httpClient,
        toLegacyPreparation(stored),
      ) as SanremoYOUDevice);
    const detected = signal(device.isYoumodDetected());
    // Polled each second: only a change may render the pages again.
    const youmod = signal<YoumodState>(YOUMOD_NOT_SEEN, { equal: sameValues });
    const telemetry = signal<SanremoTelemetry | undefined>(undefined, {
      equal: sameValues,
    });
    const session: Session = {
      url,
      device,
      owned: !borrowed,
      detected,
      youmod,
      telemetry,
      scheduler: signal<SanremoScheduler | undefined>(undefined),
      users: 0,
      timer: setInterval(() => {
        detected.set(device.isYoumodDetected());
        youmod.set(device.getYoumodState());
        telemetry.set(
          device.hasStatus()
            ? sanremoTelemetry(device.getActualShotData())
            : undefined,
        );
      }, DETECTION_POLL_MS),
    };
    this.sessions.set(uuid, session);
    if (session.owned) {
      // The screens show a machine that is off or away; it is found once it comes.
      device.askToReconnect = false;
      device.connectToSocket().catch(() => false);
    }
    return session;
  }

  private release(uuid: string, session: Session): void {
    session.users--;
    if (session.users > 0) {
      return;
    }
    clearInterval(session.timer);
    if (session.owned) {
      session.device.disconnectSocket();
    }
    if (this.sessions.get(uuid) === session) {
      this.sessions.delete(uuid);
    }
  }
}

function sameValues(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

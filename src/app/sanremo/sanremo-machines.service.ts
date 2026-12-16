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

/** The brew's share of the machine; `device` may be the one a screen opened. */
export interface SanremoHold {
  readonly device: SanremoYOUDevice;
  /** Closes the socket only when no screen uses the machine any more. */
  readonly release: () => void;
}

interface Session {
  /** The machine takes one socket client, so one session per address. */
  readonly url: string;
  readonly device: SanremoYOUDevice;
  readonly detected: WritableSignal<boolean>;
  readonly youmod: WritableSignal<YoumodState>;
  readonly telemetry: WritableSignal<SanremoTelemetry | undefined>;
  readonly scheduler: WritableSignal<SanremoScheduler | undefined>;
  readonly timer: ReturnType<typeof setInterval>;
  /** Screens and brews; the socket closes with the last of them. */
  users: number;
  /** A brew keeps its machine even after its method moved to a new address. */
  brews: number;
}

/** How often the screens look at what the socket has reported. */
const DETECTION_POLL_MS = 1000;

/**
 * The Sanremo YOU at an address while a profile screen or a brew uses it:
 * one connection for all of them, as the machine accepts only one socket
 * client, closed when the last one goes. The firmware tells itself only
 * through the telemetry of that connection.
 */
@Service()
export class SanremoMachines {
  private readonly preparations = inject(PreparationStore);
  private readonly httpClient = inject(HttpClient);
  private readonly sessions = new Map<string, Session>();

  /** The brew joins the connection open at its address, or opens it for the screens. */
  public hold(device: SanremoYOUDevice): SanremoHold {
    const url = device.getConnectionURL();
    const session = this.sessions.get(url) ?? this.open(url, device);
    session.brews++;
    session.device.askToReconnect = true;
    session.device.forgetStartedShot();
    return {
      device: session.device,
      release: this.join(session, () => {
        session.brews--;
        // Without a brew the screens show an absent machine themselves.
        session.device.askToReconnect = session.brews > 0;
        if (session.users > 1) {
          this.keepConnected(session.device);
        }
      }),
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
    const session = this.sessions.get(url) ?? this.open(url, this.make(stored));
    // A brew opens its socket only once its graph listens.
    this.keepConnected(session.device);
    const release = this.join(session);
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

  /** The returned release counts once, however often it is called. */
  private join(session: Session, leave?: () => void): () => void {
    session.users++;
    let given = false;
    return () => {
      if (given) {
        return;
      }
      given = true;
      leave?.();
      session.users--;
      if (session.users === 0) {
        this.end(session);
      }
    };
  }

  private make(stored: DeepReadonly<IPreparation>): SanremoYOUDevice {
    const device = makePreparationDevice(
      PreparationDeviceType.SANREMO_YOU,
      this.httpClient,
      toLegacyPreparation(stored),
    ) as SanremoYOUDevice;
    // The screens show a machine that is off or away; it is found once it comes.
    device.askToReconnect = false;
    return device;
  }

  private keepConnected(device: SanremoYOUDevice): void {
    if (!device.hasConnection()) {
      device.connectToSocket().catch(() => false);
    }
  }

  private open(url: string, device: SanremoYOUDevice): Session {
    const detected = signal(device.isYoumodDetected());
    // Polled each second: only a change may render the pages again.
    const youmod = signal<YoumodState>(YOUMOD_NOT_SEEN, { equal: sameValues });
    const telemetry = signal<SanremoTelemetry | undefined>(undefined, {
      equal: sameValues,
    });
    const session: Session = {
      url,
      device,
      detected,
      youmod,
      telemetry,
      scheduler: signal<SanremoScheduler | undefined>(undefined),
      users: 0,
      brews: 0,
      timer: setInterval(() => {
        // A screen may outlive its method; its machine must not keep reconnecting.
        if (session.brews === 0 && !this.isStored(url)) {
          this.end(session);
          return;
        }
        detected.set(device.isYoumodDetected());
        youmod.set(device.getYoumodState());
        telemetry.set(
          device.hasStatus()
            ? sanremoTelemetry(device.getActualShotData())
            : undefined,
        );
      }, DETECTION_POLL_MS),
    };
    this.sessions.set(url, session);
    return session;
  }

  private isStored(url: string): boolean {
    return this.preparations
      .entries()
      .some(
        (entry) =>
          entry.connectedPreparationDevice.type ===
            PreparationDeviceType.SANREMO_YOU &&
          entry.connectedPreparationDevice.url === url,
      );
  }

  private end(session: Session): void {
    if (this.sessions.get(session.url) !== session) {
      return;
    }
    this.sessions.delete(session.url);
    clearInterval(session.timer);
    session.device.disconnectSocket();
  }
}

function sameValues(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

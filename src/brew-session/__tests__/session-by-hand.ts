import { signal } from '@angular/core';

import { Subject } from 'rxjs';

import type { BluetoothScale } from '../../classes/devices/bluetoothDevice';
import type { PreparationDevice } from '../../classes/preparationDevice/preparationDevice';
import { Settings } from '../../classes/settings/settings';
import { FlowSeriesBuffer } from '../../components/brews/graph/flow-series-buffer';
import type { PreparationDeviceType } from '../../enums/preparationDevice/preparationDeviceType';
import { PREPARATION_STYLE_TYPE } from '../../enums/preparations/preparationStyleTypes';
import type { ISettings } from '../../interfaces/settings/iSettings';
import { DeviceState } from '../../stores/devices/device-state';
import { BREW_FORM, type BrewMode } from '../brew-modes';
import type { DeviceChange } from '../brew-parts';
import { BrewRun } from '../brew-run';
import type {
  BrewPlan,
  ChosenAtMachine,
  MachineAtHand,
  MachineConnection,
  MachineMoment,
} from '../brew-session';
import type { FormerFormOptions } from '../former-form';

/** An espresso of 18 g without a machine, whose form has a field for the first drip. */
export const AN_ESPRESSO: BrewPlan = {
  style: PREPARATION_STYLE_TYPE.ESPRESSO,
  dose: 18,
  beverage: 0,
  wants: { bloom: false, firstDrip: true },
  oneOfTwoCups: false,
};

/** The machine of a method, as a test says it is. */
export interface HandMachine {
  readonly type: PreparationDeviceType;
  /** Undefined while it is looked for. */
  readonly connected?: boolean;
  /** There once it has answered; without it the brew has no machine. */
  readonly driver?: object;
  /** What the brew has chosen at it. */
  readonly params?: object;
  /** That of a Sanremo YOU, by default 1 s for each program. */
  readonly lag?: MachineConnection['lag'];
}

/**
 * A session with nothing of the app around it. The test says what is connected, set and chosen,
 * and all of that can change at any time. With the devices of the app a session is in the specs
 * of whole brews.
 */
export class SessionByHand {
  public readonly devices = new DeviceState();
  public readonly settings = signal(new Settings());
  public readonly chart = new FlowSeriesBuffer();
  public readonly moments$ = new Subject<MachineMoment>();
  public readonly deviceChanges$ = new Subject<DeviceChange>();
  /** Whether the app was told last that a brew runs here. */
  public isRecording = false;
  /** What was logged, "webhook" for each call of that, and each notice after the end, in turn. */
  public readonly happened: string[] = [];
  public readonly machine: MachineAtHand;
  public readonly run: BrewRun;
  private readonly plan = signal(AN_ESPRESSO);
  private readonly connection = signal<MachineConnection | undefined>(
    undefined,
  );

  constructor({
    mode = BREW_FORM,
    settings = {},
    hasBluetooth = true,
    isDrawn = true,
    ...form
  }: {
    readonly mode?: BrewMode;
    readonly settings?: Partial<ISettings>;
    readonly hasBluetooth?: boolean;
    readonly isDrawn?: boolean;
  } & Partial<
    Pick<
      FormerFormOptions,
      | 'clockSetBySession'
      | 'countsDown'
      | 'cover'
      | 'coversUntilShot'
      | 'marks'
      | 'showsTime'
    >
  > = {}) {
    this.set(settings);
    this.machine = {
      connection: this.connection.asReadonly(),
      moments$: this.moments$,
    };
    this.run = new BrewRun(
      {
        mode,
        plan: () => this.plan(),
        machine: this.machine,
        chart: isDrawn ? this.chart : undefined,
        ...form,
      },
      {
        devices: this.devices,
        deviceChanges$: this.deviceChanges$,
        awaitedScale: () => '',
        hasBluetooth,
        settings: this.settings,
        callWebhook: () => this.happened.push('webhook'),
        noteRecording: (runs) => (this.isRecording = runs),
        words: { failed: () => 'failed', nameOfGeneral: String },
        noticeAfterEnd: (key, tone) => this.happened.push(`${tone} ${key}`),
        log: (line) => this.happened.push(line),
        logError: (line) => this.happened.push(line),
      },
    );
  }

  public set(settings: Partial<ISettings>): void {
    this.settings.update((before) =>
      Object.assign(new Settings(), before, settings),
    );
  }

  /** What differs from the espresso in the form. */
  public choose(plan: Partial<BrewPlan>): void {
    this.plan.set({ ...AN_ESPRESSO, ...plan });
  }

  /** The scale is there from now on, or none with `null`. */
  public connect(scale: BluetoothScale | null): void {
    this.devices.setScale(scale);
    this.run.parts.scaleLink.followScale();
  }

  /** The machine is as the test says from now on; undefined for a method without one. */
  public connectMachine(machine: HandMachine | undefined): void {
    const { params = {}, ...connection } = machine ?? {};
    this.plan.update((before) => ({
      ...before,
      choice: machine
        ? ({ type: machine.type, params } as ChosenAtMachine)
        : undefined,
    }));
    this.connection.set(
      machine &&
        ({
          driver: undefined,
          connected: undefined,
          lag: () => 1,
          ...connection,
        } as MachineConnection & { driver: PreparationDevice }),
    );
  }
}

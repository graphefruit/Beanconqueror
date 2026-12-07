import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';

import {
  IonIcon,
  IonModalToken,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline, warningOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  SANREMO_STEAM_PRESSURE_RANGE,
  SANREMO_TEMPERATURE_RANGE,
  SanremoApiError,
  sanremoErrorKey,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { YoumodCommand } from '../../../../classes/preparationDevice/sanremo/youmod-channel';
import { YoumodEcoMode } from '../../../../classes/preparationDevice/sanremo/youmod-telemetry';
import { LagCardComponent } from '../../../../components/ui/lag-card/lag-card.component';
import { IPreparation } from '../../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../../services/a11y/announcer.service';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../../services/uiToast';
import { DeepReadonly } from '../../../../stores/core/read-only';
import { profileCounts } from '../../../../stores/sanremo/profile-list-rules';
import { SanremoLibraryStore } from '../../../../stores/sanremo/sanremo-library.store';
import {
  careLock,
  careState,
  clockText,
  daysText,
  firmwareOf,
  firmwareState,
  goesAway,
  machineReport,
  readIncomplete,
  readsAgain,
  SANREMO_DECK_LIGHT,
  SANREMO_DECK_LIGHT_DEFAULT,
  SANREMO_PURGE_DEFAULT,
  SANREMO_PURGE_SECONDS,
  SanremoFirmware,
  sanremoParts,
  SanremoReach,
  SanremoSetpointKey,
  SanremoSetpoints,
  scheduleWindows,
  setpointsRead,
} from '../../../../stores/sanremo/sanremo-machine-rules';
import { SanremoProfileStore } from '../../../../stores/sanremo/sanremo-profile.store';
import {
  SanremoMachine,
  SanremoMachines,
} from '../../../sanremo/sanremo-machines.service';
import {
  sanremoProfilesPath,
  sanremoSchedulePath,
} from '../../../sanremo/sanremo-paths';
import { SrConfirmSheetComponent } from '../../../sanremo/sr-confirm-sheet.component';
import { openSrSheet, SR_APPLY } from '../../../sanremo/sr-sheet';
import { appLanguage } from '../../../sanremo/sr-text';
import { SrValueSheetComponent } from '../../../sanremo/sr-value-sheet.component';
import { openChoice } from '../../../settings/group/open-choice';
import { MachineLags, ShownLag } from '../machine-lags';
import { MachineWrites } from '../machine-writes';
import { SanremoFirmwareComponent } from '../sanremo/sanremo-firmware.component';
import {
  SanremoSetpointWrite,
  SanremoTempRow,
  SanremoTempSheetComponent,
} from '../sanremo/sanremo-temp-sheet.component';

const TARGETS = { coffee: 'coffeeBoiler', group: 'group' } as const;

/** One setpoint as the machine holds it. */
function readSetpoint(
  device: SanremoMachine['device'],
  key: SanremoSetpointKey,
): Promise<number> {
  return key === 'steam'
    ? device.getSteamPressure()
    : device.getApiTemperature(TARGETS[key]);
}

const ENERGY_KEYS: Readonly<Record<YoumodEcoMode, string>> = {
  ready: 'SANREMO_MACHINE_ENERGY_READY',
  lowReady: 'SANREMO_MACHINE_ENERGY_LOW_READY',
  coffeeEco: 'SANREMO_MACHINE_ENERGY_COFFEE_ECO',
};

const LIGHT_KEYS = [
  'SANREMO_MACHINE_LIGHT_OFF',
  'SANREMO_MACHINE_LIGHT_LOW',
  'SANREMO_MACHINE_LIGHT_MEDIUM',
  'SANREMO_MACHINE_LIGHT_HIGH',
] as const;

const CARE_HINTS = {
  standby: 'SANREMO_MACHINE_CARE_STANDBY',
  brewing: 'SANREMO_MACHINE_CARE_BREWING',
  unknown: 'SANREMO_MACHINE_CARE_UNKNOWN',
} as const;

type CareId = 'backflush' | 'purge' | 'light' | 'energy';

/**
 * The Sanremo YOU part of the machine page (concept K9 V4, k9-sanremo and
 * k9-sr-*): what the machine reports, its firmware, temperatures and steam,
 * the scheduler, the profiles, the lag per program, and care and energy.
 * Profiles, care and energy belong to custom; care and energy wait for the
 * machine to report YOUmod. Unlike k9-sr-weg, what the machine cannot answer
 * now stays in view greyed out, and fills in once it answers. Every command
 * says what went wrong.
 */
@Component({
  selector: 'app-machine-sanremo-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, LagCardComponent, SanremoFirmwareComponent, IonIcon],
  styleUrls: ['./machine-section.scss', '../sanremo/sanremo-rows.scss'],
  template: `
    @if (report(); as shown) {
      <div
        class="m-state bare warn"
        [attr.role]="shown.alarm ? 'alert' : 'status'"
      >
        <ion-icon name="warning-outline" aria-hidden="true" />
        <span class="m-texts">
          <span class="m-state-title">{{ shown.title | translate }}</span>
          @for (key of shown.keys; track key) {
            <span class="m-value">{{ key | translate }}</span>
          }
        </span>
      </div>
    }

    <app-sanremo-firmware
      [choice]="firmware()"
      [state]="state()"
      [standardLine]="texts().standard"
      [detail]="texts().detected"
      [checking]="checking()"
      (chose)="choose($event)"
      (recheck)="recheck()"
    />

    <h2 class="bq-section-title">
      {{ 'SANREMO_MACHINE_TEMPERATURES' | translate }}
    </h2>
    <div class="m-card">
      @for (row of tempRows(); track row.key) {
        <button
          type="button"
          class="m-navrow"
          [attr.aria-haspopup]="row.open ? 'dialog' : null"
          [attr.aria-disabled]="row.idle"
          [attr.aria-label]="row.said"
          (click)="openTemperatures(row.key)"
        >
          <span class="m-texts">
            <span class="m-label">{{ row.label }}</span>
            <span class="m-value">{{ row.value }}</span>
          </span>
          <ion-icon
            [flipRtl]="true"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      }
    </div>
    <h2 class="bq-section-title">
      {{ 'SANREMO_MACHINE_SCHEDULE' | translate }}
    </h2>
    <div class="m-card">
      <button
        type="button"
        class="m-navrow"
        [attr.aria-disabled]="parts().schedule !== 'open'"
        (click)="openSchedule()"
      >
        <span class="m-texts">
          <span class="m-label">{{
            'SANREMO_MACHINE_SCHEDULE' | translate
          }}</span>
          <span class="m-value">{{ texts().schedule }}</span>
        </span>
        <ion-icon
          [flipRtl]="true"
          name="chevron-forward-outline"
          aria-hidden="true"
        />
      </button>
    </div>
    @if (reach() === 'away') {
      <p class="m-intro">{{ 'SANREMO_MACHINE_AWAY_HINT' | translate }}</p>
    }

    @if (parts().profiles !== 'hidden') {
      <h2 class="bq-section-title">
        {{ 'PREPARATION_MACHINE_PROFILES' | translate }}
      </h2>
      <div class="m-card">
        <button
          type="button"
          id="machine-sanremo-profiles"
          class="m-navrow"
          [attr.aria-label]="
            'PREPARATION_MACHINE_SANREMO_PROFILES_SAID' | translate: counts()
          "
          (click)="openProfiles()"
        >
          <span class="m-texts">
            <span class="m-label">{{
              'PREPARATION_MACHINE_PROFILES' | translate
            }}</span>
            <span class="m-value">{{
              'PREPARATION_MACHINE_SANREMO_PROFILES' | translate: counts()
            }}</span>
          </span>
          <ion-icon
            [flipRtl]="true"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      </div>
    }

    <h2 class="bq-section-title">
      {{ 'PREPARATION_MACHINE_LAG_PER_PROGRAM' | translate }}
    </h2>
    @if (first(); as lag) {
      <app-lag-card
        cardId="lag-p1"
        [program]="lag.texts.label"
        [title]="lag.texts.title"
        [origin]="lag.texts.origin"
        [misses]="lag.entry.misses"
        [alt]="lag.texts.alt"
        [hint]="lag.texts.hint"
        [resetLabel]="lag.texts.reset"
        (resetTapped)="reset(lag)"
      />
    }
    <div class="m-card m-gap">
      @for (lag of others(); track lag.entry.key) {
        <button
          type="button"
          class="m-navrow"
          aria-haspopup="dialog"
          (click)="open(lag)"
        >
          <span class="m-texts">
            <span class="m-label">{{ lag.texts.label }}</span>
            <span class="m-value">{{ lag.texts.title }}</span>
          </span>
          <ion-icon
            [flipRtl]="true"
            name="chevron-forward-outline"
            aria-hidden="true"
          />
        </button>
      }
    </div>
    <p class="m-intro">{{ 'PREPARATION_MACHINE_TARGET_HINT' | translate }}</p>

    @if (parts().care !== 'hidden') {
      <h2 class="bq-section-title">
        {{ 'SANREMO_MACHINE_CARE' | translate }}
      </h2>
      <div class="m-card">
        @for (row of careRows(); track row.id) {
          <button
            type="button"
            class="m-navrow"
            [attr.aria-haspopup]="row.reason ? null : 'dialog'"
            [attr.data-care]="row.id"
            [attr.aria-disabled]="!!row.reason"
            (click)="care(row.id, row.reason)"
          >
            <span class="m-texts">
              <span class="m-label">{{ row.label | translate }}</span>
              <span class="m-value">{{ row.value }}</span>
            </span>
            <ion-icon
              [flipRtl]="true"
              name="chevron-forward-outline"
              aria-hidden="true"
            />
          </button>
        }
      </div>
    }
  `,
})
export class MachineSanremoSectionComponent {
  private readonly lags = inject(MachineLags);
  private readonly library = inject(SanremoLibraryStore);
  private readonly profiles = inject(SanremoProfileStore);
  private readonly machines = inject(SanremoMachines);
  private readonly writes = inject(MachineWrites);
  private readonly toast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly navController = inject(NavController);
  private readonly destroyRef = inject(DestroyRef);
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly choice = openChoice();
  private readonly language = appLanguage();

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  /** Whether the machine answered the last read; the page above shows its power. */
  public readonly reached = output<boolean>();

  private readonly machine = signal<SanremoMachine | undefined>(undefined);
  private readonly params = computed(
    () =>
      (this.preparation().connectedPreparationDevice.customParams ??
        {}) as Readonly<Record<string, unknown>>,
  );
  protected readonly firmware = computed(() => firmwareOf(this.params()));
  protected readonly state = computed(() =>
    firmwareState(this.firmware(), !!this.machine()?.detected()),
  );
  private readonly telemetry = computed(() => this.machine()?.telemetry());
  /** Changes only when the socket comes or goes, not with each report. */
  private readonly online = computed(() => !!this.telemetry());
  private readonly address = computed(
    () => this.preparation().connectedPreparationDevice.url,
  );
  private readonly youmod = computed(() => this.machine()?.youmod());
  protected readonly report = computed(() => {
    const report = machineReport(this.telemetry());
    return (
      report && {
        ...report,
        title: report.alarm
          ? 'SANREMO_MACHINE_REPORT_ALARM'
          : 'SANREMO_MACHINE_REPORT_WARNING',
      }
    );
  });

  private readonly board = signal('');
  /** What the machine gave; a value it refused or garbled stays out. */
  private readonly setpoints = signal<Partial<SanremoSetpoints> | undefined>(
    undefined,
  );
  /** The setpoint a tap on its "not readable" row asks for again. */
  private readonly asking = signal<SanremoSetpointKey | undefined>(undefined);
  private readonly scheduleUnreadable = signal(false);
  /** The schedule page may have read the scheduler since. */
  private readonly incomplete = computed(() =>
    readIncomplete(
      this.setpoints(),
      this.scheduleUnreadable() && !this.machine()?.scheduler(),
    ),
  );
  protected readonly reach = signal<SanremoReach>('reading');
  /** The last outcome of a read, so only a change is told. */
  private settled: SanremoReach = 'reading';
  /** The board version is asked once per machine that answered, not with each read. */
  private boardAsked = false;
  protected readonly checking = signal(false);
  protected readonly parts = computed(() =>
    sanremoParts(this.state(), this.reach()),
  );

  private readonly purgeSeconds = computed(() => {
    const seconds = this.params().purgeSeconds;
    return typeof seconds === 'number' ? seconds : SANREMO_PURGE_DEFAULT;
  });
  private readonly deckLight = computed(() => {
    const percent = this.params().deckLight;
    return typeof percent === 'number' ? percent : SANREMO_DECK_LIGHT_DEFAULT;
  });

  private readonly all = computed(() => this.lags.of(this.preparation()));
  protected readonly first = computed(() => this.all()[0]);
  protected readonly others = computed(() => this.all().slice(1));
  protected readonly counts = computed(() =>
    profileCounts(this.library.profiles(), this.profiles.profiles().length),
  );

  /** "93,0": one decimal in the language of the app. */
  private readonly decimal = computed(() => {
    const format = new Intl.NumberFormat(this.language(), {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    });
    return (value: number) => format.format(value);
  });

  protected readonly texts = computed(() => {
    this.language();
    const youmod = this.youmod();
    const board = this.board()
      ? this.text('SANREMO_MACHINE_BOARD', { version: this.board() })
      : '';
    return {
      standard: [this.text('SANREMO_MACHINE_FIRMWARE_STANDARD_HINT'), board]
        .filter(Boolean)
        .join(' · '),
      detected:
        youmod?.groupCelsius === undefined
          ? this.text('SANREMO_MACHINE_DETECTED_CONNECTING')
          : this.text('SANREMO_MACHINE_DETECTED_GROUP', {
              celsius: this.celsius(youmod.groupCelsius),
              mode: this.text(ENERGY_KEYS[youmod.eco ?? 'ready']),
            }),
      schedule:
        this.reach() === 'away'
          ? this.text('SANREMO_MACHINE_AWAY')
          : this.scheduleLine(),
    };
  });

  /** The rows of the sheet "Temperaturen und Dampf", with what the machine reports. */
  private readonly sheetRows = computed((): SanremoTempRow[] => {
    this.language();
    const decimal = this.decimal();
    const actual = this.actual();
    const { min, max } = SANREMO_TEMPERATURE_RANGE;
    const celsius = {
      min,
      max,
      step: 0.1,
      unit: '°C',
      unitName: this.text('SANREMO_MACHINE_DEGREES'),
      format: (value: number) => this.celsius(value),
    };
    const range = `${min}–${max}\u00a0°C`;
    return [
      {
        key: 'coffee',
        label: this.text('SANREMO_MACHINE_COFFEE_BOILER'),
        line: this.withActual(range, actual.coffee),
        ...celsius,
      },
      {
        key: 'group',
        label: this.text('SANREMO_MACHINE_GROUP'),
        line: this.withActual(range, actual.group),
        ...celsius,
      },
      {
        key: 'steam',
        label: this.text('SANREMO_MACHINE_STEAM'),
        line: [
          this.withActual(
            `${decimal(SANREMO_STEAM_PRESSURE_RANGE.min)}–${decimal(SANREMO_STEAM_PRESSURE_RANGE.max)}\u00a0bar`,
            actual.steam,
          ),
          actual.boiler,
        ]
          .filter(Boolean)
          .join(' · '),
        min: SANREMO_STEAM_PRESSURE_RANGE.min,
        max: SANREMO_STEAM_PRESSURE_RANGE.max,
        step: 0.1,
        unit: 'bar',
        unitName: 'bar',
        format: (value: number) => `${decimal(value)}\u00a0bar`,
      },
    ];
  });

  /** "Soll 93,0 · ist 93,1 °C", "Soll 0,7 · ist 0,8 bar · Boiler 117 °C". */
  protected readonly tempRows = computed(() => {
    const set = this.setpoints();
    const actual = this.actual();
    const decimal = this.decimal();
    const waiting =
      this.reach() === 'away'
        ? 'SANREMO_MACHINE_AWAY'
        : 'SANREMO_MACHINE_READING';
    const reached = this.parts().temperatures === 'open';
    return this.sheetRows().map((row) => {
      const held = set?.[row.key];
      const asking = this.asking() === row.key;
      // A gap the machine was reached for is read again on a tap.
      const unreadable = held === undefined && !!set && reached && !asking;
      let value: string;
      if (unreadable) {
        value = this.text('SANREMO_MACHINE_UNREADABLE');
      } else if (held === undefined) {
        // While the machine is asked again, a gap says so instead of "not readable".
        value = this.text(asking ? 'SANREMO_MACHINE_READING' : waiting);
      } else {
        value = actual[row.key]
          ? this.text('SANREMO_MACHINE_SET_ACTUAL', {
              set: decimal(held),
              actual: actual[row.key],
            })
          : this.text('SANREMO_MACHINE_SET_ONLY', { set: row.format(held) });
        if (row.key === 'steam' && actual.boiler) {
          value += ` · ${actual.boiler}`;
        }
      }
      return {
        key: row.key,
        label: row.label,
        value,
        open: reached && held !== undefined,
        /** A tap does nothing but say why. */
        idle: !reached || asking,
        said: unreadable
          ? this.text('SANREMO_MACHINE_UNREADABLE_SAID', { label: row.label })
          : null,
      };
    });
  });

  protected readonly careRows = computed(() => {
    this.language();
    const waiting = careLock(this.state(), this.reach());
    const care = careState(this.telemetry());
    const busy = waiting || (care === 'ready' ? '' : CARE_HINTS[care]);
    const light = SANREMO_DECK_LIGHT.findIndex(
      (percent) => percent === this.deckLight(),
    );
    const eco = this.youmod()?.eco;
    const energy = waiting || (eco ? ENERGY_KEYS[eco] : '');
    // The reason a row cannot send now is its value, and the toast on a tap.
    const rows: {
      id: CareId;
      label: string;
      value: string;
      reason: string;
    }[] = [
      {
        id: 'backflush',
        label: 'SANREMO_MACHINE_BACKFLUSH',
        value: this.text(busy || 'SANREMO_MACHINE_BACKFLUSH_HINT'),
        reason: busy,
      },
      {
        id: 'purge',
        label: 'SANREMO_MACHINE_PURGE',
        value: busy
          ? this.text(busy)
          : this.text('SANREMO_MACHINE_SECONDS', {
              seconds: this.purgeSeconds(),
            }),
        reason: busy,
      },
      {
        id: 'light',
        label: 'SANREMO_MACHINE_DECK_LIGHT',
        value: this.text(waiting || LIGHT_KEYS[Math.max(light, 0)]),
        reason: waiting,
      },
      {
        id: 'energy',
        label: 'SANREMO_MACHINE_ENERGY',
        value: energy && this.text(energy),
        reason: waiting,
      },
    ];
    return rows;
  });

  public constructor() {
    addIcons({ chevronForwardOutline, warningOutline });
    // The address sheet or the Wi-Fi search may set an address while the page is open.
    effect(() => {
      this.address();
      untracked(() => this.connect());
    });
    let wasOnline = false;
    effect(() => {
      const online = this.online();
      untracked(() => {
        if (goesAway(this.reach(), wasOnline && !online)) {
          this.setpoints.set(undefined);
          this.settle('away');
        } else if (online && readsAgain(this.reach(), this.incomplete())) {
          void this.read();
        }
        wasOnline = online;
      });
    });
  }

  /** The page above learns a change; a screen reader hears the machine come back. */
  private settle(reach: 'read' | 'away'): void {
    if (reach !== this.settled) {
      if (this.settled === 'away') {
        this.announcer.announce(this.text('SANREMO_MACHINE_REACHED'));
      }
      this.reached.emit(reach === 'read');
    }
    this.settled = reach;
    this.reach.set(reach);
  }

  /** A new address is another machine: nothing of the old one stays. */
  private connect(): void {
    this.machine()?.release();
    this.machine.set(
      this.machines.use(this.preparation().config.uuid, this.destroyRef),
    );
    this.setpoints.set(undefined);
    this.asking.set(undefined);
    this.scheduleUnreadable.set(false);
    this.board.set('');
    this.boardAsked = false;
    void this.read();
  }

  /** Setpoints, scheduler and board version; the socket brings the rest. */
  private async read(): Promise<void> {
    const machine = this.machine();
    if (!machine) {
      this.settle('away');
      return;
    }
    const wasOnline = this.online();
    const current = () => this.machine() === machine;
    this.reach.set('reading');
    const device = machine.device;
    if (!this.boardAsked) {
      device
        .getIdInfo()
        .then((info) => {
          if (current()) {
            this.board.set(info.fwBoard);
          }
        })
        .catch(() => undefined);
    }
    // The device logs which path failed and why.
    void machine
      .readScheduler()
      .then(
        () => false,
        () => true,
      )
      .then((unreadable) => {
        if (current()) {
          this.scheduleUnreadable.set(unreadable);
        }
      });
    const [coffee, group, steam] = await Promise.allSettled([
      device.getApiTemperature('coffeeBoiler'),
      device.getApiTemperature('group'),
      device.getSteamPressure(),
    ]);
    if (!current()) {
      return;
    }
    const { reach, values } = setpointsRead({ coffee, group, steam });
    if (reach === 'read') {
      this.boardAsked = true;
      this.setpoints.set(values);
      this.settle('read');
      return;
    }
    this.setpoints.set(undefined);
    this.settle('away');
    // It came up while this read waited: once more, never in a loop.
    if (!wasOnline && this.online()) {
      void this.read();
    }
  }

  protected choose(firmware: SanremoFirmware): void {
    void this.writes.param(this.preparation(), 'firmware', firmware);
  }

  /** Asks the machine again; YOUmod tells itself in the runtime and on the socket. */
  protected async recheck(): Promise<void> {
    const device = this.machine()?.device;
    if (!device || this.checking()) {
      return;
    }
    this.checking.set(true);
    try {
      await device.deviceConnected();
      if (!device.isConnected()) {
        await device.connectToSocket();
      }
      if (readsAgain(this.reach(), this.incomplete())) {
        void this.read();
      }
    } catch {
      void this.toast.showInfoToast(
        'PREPARATION_DEVICE.SANREMO_YOU_ERROR.UNREACHABLE',
      );
    }
    this.checking.set(false);
  }

  /** A value it could not read is asked again; only a second refusal is told. */
  protected async openTemperatures(key: SanremoSetpointKey): Promise<void> {
    if (this.asking()) {
      return;
    }
    if (this.reach() === 'read' && this.setpoints()?.[key] === undefined) {
      await this.readAgain(key);
    }
    const machine = this.machine();
    const values = this.setpoints();
    if (
      this.parts().temperatures !== 'open' ||
      !machine ||
      values?.[key] === undefined
    ) {
      this.sayLocked();
      return;
    }
    // The page learns each value at once, so a sheet swiped away loses none.
    const write: SanremoSetpointWrite = async (key, value) => {
      const device = machine.device;
      if (key === 'steam') {
        await device.setSteamPressure(value);
      } else {
        await device.setApiTemperature(TARGETS[key], value);
      }
      const [readBack] = await Promise.allSettled([readSetpoint(device, key)]);
      // A value it took but did not read back is asked for again, like any gap.
      this.hold(
        machine,
        key,
        readBack.status === 'fulfilled' ? readBack.value : undefined,
      );
      return readBack;
    };
    // Only the value tapped: a tap on steam pressure is about steam pressure.
    const row = this.sheetRows().find((each) => each.key === key);
    await openSrSheet(
      this.modalController,
      this.tablet.tablet(),
      SanremoTempSheetComponent,
      { rows: [row], values, write },
      row.label,
    );
  }

  /** Only the value asked for; the result is said once, a refusal by the toast. */
  private async readAgain(key: SanremoSetpointKey): Promise<void> {
    const machine = this.machine();
    this.asking.set(key);
    const [result] = await Promise.allSettled([
      readSetpoint(machine.device, key),
    ]);
    this.asking.set(undefined);
    // Only a refusal is an answer; anything else may mean the machine is gone.
    if (
      result.status === 'rejected' &&
      !(
        result.reason instanceof SanremoApiError &&
        result.reason.code === 'REJECTED'
      )
    ) {
      await this.read();
      return;
    }
    if (
      result.status === 'fulfilled' &&
      this.hold(machine, key, result.value)
    ) {
      const row = this.sheetRows().find((each) => each.key === key);
      this.announcer.announce(
        this.text('SANREMO_MACHINE_VALUE_READ', {
          label: row.label,
          value: row.format(result.value),
        }),
      );
    }
  }

  /** Whether the page now shows what this machine holds for the key. */
  private hold(
    machine: SanremoMachine,
    key: SanremoSetpointKey,
    value: number | undefined,
  ): boolean {
    // Gone or replaced meanwhile: its next read brings everything.
    if (this.machine() !== machine || !this.setpoints()) {
      return false;
    }
    this.setpoints.update((set) => ({ ...set, [key]: value }));
    return true;
  }

  protected async openSchedule(): Promise<void> {
    if (this.parts().schedule !== 'open') {
      this.sayLocked();
      return;
    }
    await this.navigate(sanremoSchedulePath(this.preparation().config.uuid));
  }

  /** A greyed-out row says why, as the care rows do. */
  private sayLocked(): void {
    const reach = this.reach();
    void this.toast.showInfoToast(
      reach === 'away'
        ? 'SANREMO_MACHINE_AWAY'
        : reach === 'read'
          ? 'SANREMO_MACHINE_UNREADABLE'
          : 'SANREMO_MACHINE_READING',
    );
  }

  protected openProfiles(): Promise<void> {
    return this.navigate(sanremoProfilesPath(this.preparation().config.uuid));
  }

  /** Over the barista mode the page is a modal; its subpages are pages. */
  private async navigate(path: string[]): Promise<void> {
    await this.hostModal?.dismiss(undefined, 'closed');
    await this.navController.navigateForward(path);
  }

  /** Before YOUmod, in standby or during a shot a care row says why instead of sending. */
  protected async care(id: CareId, reason: string): Promise<void> {
    if (reason) {
      void this.toast.showInfoToast(reason);
      return;
    }
    switch (id) {
      case 'backflush':
        return this.backflush();
      case 'purge':
        return this.purge();
      case 'light':
        return this.light();
      case 'energy':
        return this.energy();
    }
  }

  private async backflush(): Promise<void> {
    const confirmed = await SrConfirmSheetComponent.ask(
      this.modalController,
      this.tablet.tablet(),
      {
        title: this.text('SANREMO_MACHINE_BACKFLUSH_ASK'),
        text: this.text('SANREMO_MACHINE_BACKFLUSH_TEXT'),
        confirm: this.text('SANREMO_MACHINE_START'),
      },
    );
    if (confirmed) {
      await this.command(
        { kind: 'backflush' },
        'SANREMO_MACHINE_BACKFLUSH_STARTED',
      );
    }
  }

  private async purge(): Promise<void> {
    const title = this.text('SANREMO_MACHINE_PURGE');
    const { data, role } = await openSrSheet<number>(
      this.modalController,
      this.tablet.tablet(),
      SrValueSheetComponent,
      {
        title,
        field: {
          kind: 'number',
          value: this.purgeSeconds(),
          bounds: SANREMO_PURGE_SECONDS,
          unit: 's',
          unitName: this.text('SANREMO_MACHINE_SECONDS_NAME'),
          canSwitchOff: false,
        },
        note: this.text('SANREMO_MACHINE_PURGE_NOTE'),
        applyLabel: 'SANREMO_MACHINE_PURGE_START',
      },
      title,
    );
    if (role !== SR_APPLY || typeof data !== 'number') {
      return;
    }
    if (data !== this.purgeSeconds()) {
      void this.writes.param(this.preparation(), 'purgeSeconds', data);
    }
    await this.command(
      { kind: 'purge', seconds: data },
      'SANREMO_MACHINE_PURGE_STARTED',
    );
  }

  private async light(): Promise<void> {
    const percent = await this.choice(
      this.text('SANREMO_MACHINE_DECK_LIGHT'),
      SANREMO_DECK_LIGHT.map((value, index) => ({
        value,
        label: LIGHT_KEYS[index],
      })),
      this.deckLight(),
    );
    // The machine does not report it, so BeanConqueror keeps what it sent.
    if (
      percent !== undefined &&
      (await this.command({ kind: 'deckLights', percent }))
    ) {
      void this.writes.param(this.preparation(), 'deckLight', percent);
    }
  }

  private async energy(): Promise<void> {
    const modes = Object.keys(ENERGY_KEYS) as YoumodEcoMode[];
    const mode = await this.choice(
      this.text('SANREMO_MACHINE_ENERGY'),
      modes.map((value) => ({ value, label: ENERGY_KEYS[value] })),
      this.youmod()?.eco,
    );
    if (mode !== undefined) {
      await this.command({ kind: 'eco', mode }, 'SANREMO_MACHINE_SENT');
    }
  }

  /** Sends over the YOUmod queue; says that it was sent, or what went wrong. */
  private async command(
    command: YoumodCommand,
    sentKey = '',
  ): Promise<boolean> {
    try {
      await this.machine().device.sendYoumodCommand(command);
    } catch (error) {
      // The key names what went wrong; the cause stays in the log.
      const message = sanremoErrorKey(error);
      void this.toast.showInfoToast(message);
      return false;
    }
    if (sentKey) {
      void this.toast.showInfoToast(sentKey);
    }
    return true;
  }

  protected reset(lag: ShownLag): void {
    void this.lags.reset(this.preparation(), lag.entry);
  }

  protected open(lag: ShownLag): void {
    void this.lags.open(this.preparation(), lag, !lag.entry.learned);
  }

  /** What the machine reports now, as text with its unit. */
  private actual(): Partial<Record<SanremoSetpointKey | 'boiler', string>> {
    const telemetry = this.telemetry();
    const group = this.youmod()?.groupCelsius;
    const steamBar = telemetry?.steamBar;
    const steamCelsius = telemetry?.steamCelsius;
    return {
      coffee: telemetry && this.celsius(telemetry.coffeeCelsius),
      group: group === undefined ? undefined : this.celsius(group),
      steam:
        steamBar === undefined
          ? undefined
          : `${this.decimal()(steamBar)}\u00a0bar`,
      boiler:
        steamCelsius === undefined
          ? undefined
          : this.text('SANREMO_MACHINE_STEAM_BOILER', {
              celsius: `${Math.round(steamCelsius)}\u00a0°C`,
            }),
    };
  }

  /** "an · 2 Zeitfenster · Mo–Fr 06:45". */
  private scheduleLine(): string {
    const scheduler = this.machine()?.scheduler();
    if (!scheduler) {
      return this.text(
        this.scheduleUnreadable()
          ? 'SANREMO_MACHINE_UNREADABLE'
          : 'SANREMO_MACHINE_READING',
      );
    }
    const windows = scheduleWindows(scheduler);
    const parts = [
      this.text(
        scheduler.enabled
          ? 'SANREMO_MACHINE_SCHEDULE_ON'
          : 'SANREMO_MACHINE_SCHEDULE_OFF',
      ),
      this.text(
        windows.length === 1
          ? 'SANREMO_MACHINE_WINDOWS_ONE'
          : 'SANREMO_MACHINE_WINDOWS_OTHER',
        { count: windows.length },
      ),
    ];
    const first = windows[0]?.value;
    if (first) {
      const names = this.text('SANREMO_MACHINE_DAY_NAMES').split(',');
      parts.push(
        `${daysText(first.days, names)} ${clockText(first.onHour, first.onMinute)}`,
      );
    }
    return parts.join(' · ');
  }

  private celsius(value: number): string {
    return `${this.decimal()(value)}\u00a0°C`;
  }

  private withActual(range: string, actual: string | undefined): string {
    return actual
      ? this.text('SANREMO_MACHINE_RANGE_ACTUAL', { range, actual })
      : range;
  }

  private text(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }
}

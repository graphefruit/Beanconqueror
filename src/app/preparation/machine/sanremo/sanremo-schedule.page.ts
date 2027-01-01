import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';

import { IonContent, IonHeader, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { powerOutline, timeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  SANREMO_SCHEDULER_SLOTS,
  sanremoErrorKey,
  SanremoSchedulerSlot,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
import { DetailGroupComponent } from '../../../../components/ui/detail/detail-group.component';
import { OpenRowComponent } from '../../../../components/ui/open-row/open-row.component';
import { SwitchRowComponent } from '../../../../components/ui/switch-row/switch-row.component';
import { appLanguage, appText } from '../../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../../services/uiToast';
import {
  clockText,
  daysText,
  freeWindow,
  sameWindow,
  SanremoWindowOutcome,
  scheduleWindows,
  windowOutcome,
} from '../../../../stores/sanremo/sanremo-machine-rules';
import {
  SanremoMachine,
  SanremoMachines,
} from '../../../../stores/sanremo/sanremo-machines.service';
import { openSrSheet, SR_APPLY } from '../../../sanremo/sr-sheet';
import { machineWay } from '../machine-way';
import { SanremoWindowSheetComponent } from './sanremo-window-sheet.component';

/** What a new window starts with: weekdays 7 to 9, then standby. */
const NEW_WINDOW: SanremoSchedulerSlot = {
  onHour: 7,
  onMinute: 0,
  offHour: 9,
  offMinute: 0,
  days: 31,
  after: 'eco',
};

const OUTCOME_TEXT: Readonly<Record<SanremoWindowOutcome, string>> = {
  accepted: 'SANREMO_MACHINE_WINDOW_SAVED',
  afterSwapped: 'SANREMO_MACHINE_WINDOW_AFTER_SWAPPED',
  differs: 'SANREMO_MACHINE_WINDOW_DIFFERS',
};

/**
 * The scheduler of a Sanremo YOU: on or off,
 * its windows, and a window more up to six. The machine keeps all of it;
 * a window is written only over what the machine still holds, read back at
 * once, and the page shows what the machine holds then.
 */
@Component({
  selector: 'app-sanremo-schedule-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderButtonComponent,
    HeaderComponent,
    IonContent,
    IonHeader,
    DetailGroupComponent,
    OpenRowComponent,
    SwitchRowComponent,
  ],
  styleUrl: '../../../sanremo/sanremo-page.scss',
  template: `
    <ion-header>
      <app-header
        [title]="'SANREMO_MACHINE_SCHEDULE' | translate"
        [inPane]="way.inPane"
      >
        <app-header-button
          header-slot="start"
          icon="chevron-back-outline"
          buttonClass="back"
          [ariaLabel]="
            'SANREMO_PROFILE_BACK_TO'
              | translate
                : { name: 'PREPARATION_DEVICE.TYPE.SANREMO_YOU' | translate }
          "
          (clicked)="back()"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <div class="sr-page">
        @if (scheduler(); as current) {
          <app-detail-group
            rows
            [headingLevel]="2"
            icon="power-outline"
            [heading]="'SANREMO_MACHINE_SCHEDULE' | translate"
          >
            <app-switch-row
              [name]="'SANREMO_MACHINE_SCHEDULE_SWITCH' | translate"
              [hint]="'SANREMO_MACHINE_SCHEDULE_SWITCH_HINT' | translate"
              [on]="current.enabled"
              [busy]="busy()"
              (switched)="switchTo($event)"
            />
          </app-detail-group>
          <app-detail-group
            rows
            [headingLevel]="2"
            icon="time-outline"
            [heading]="'SANREMO_MACHINE_WINDOWS' | translate"
          >
            @for (row of rows(); track row.slot) {
              <app-open-row
                strong
                [controlId]="'sanremo-window-' + row.slot"
                [name]="row.title"
                [hint]="row.after"
                [said]="row.said"
                [locked]="busy()"
                (opened)="open(row.slot, row.value)"
              />
            }
            @if (free(); as slot) {
              <app-open-row
                adds
                controlId="sanremo-window-add"
                [name]="'SANREMO_MACHINE_ADD_WINDOW' | translate"
                [hint]="
                  'SANREMO_MACHINE_ADD_WINDOW_HINT'
                    | translate: { count: slots }
                "
                [locked]="busy()"
                (opened)="add(slot)"
              />
            }
          </app-detail-group>
          <p class="sr-note">
            {{ 'SANREMO_MACHINE_SCHEDULE_NOTE' | translate }}
          </p>
        } @else {
          <p class="sr-note" role="status">{{ status() | translate }}</p>
        }
      </div>
    </ion-content>
  `,
})
export class SanremoSchedulePage implements OnInit {
  private readonly machines = inject(SanremoMachines);
  protected readonly way = machineWay();
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly toast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly text = appText();
  private readonly destroyRef = inject(DestroyRef);
  private readonly language = appLanguage();

  private readonly toggle = viewChild(SwitchRowComponent);
  protected readonly slots = SANREMO_SCHEDULER_SLOTS;
  private machine: SanremoMachine | undefined;
  private readonly read = signal<SanremoMachine['scheduler'] | undefined>(
    undefined,
  );
  protected readonly scheduler = computed(() => this.read()?.());
  protected readonly status = signal('SANREMO_MACHINE_READING');
  protected readonly busy = signal(false);

  protected readonly rows = computed(() => {
    const scheduler = this.scheduler();
    if (!scheduler) {
      return [];
    }
    this.language();
    const names = (
      this.translate.instant('SANREMO_MACHINE_DAY_NAMES') as string
    ).split(',');
    return scheduleWindows(scheduler).map(({ slot, value }) => {
      const days = daysText(value.days, names);
      const time = `${clockText(value.onHour, value.onMinute)}–${clockText(value.offHour, value.offMinute)}`;
      const after = this.translate.instant(
        value.after === 'eco'
          ? 'SANREMO_MACHINE_WINDOW_AFTER_ECO'
          : 'SANREMO_MACHINE_WINDOW_AFTER_OFF',
      ) as string;
      return {
        slot,
        value,
        title: `${days} · ${time}`,
        after,
        said: `${days}, ${time}, ${after}`,
      };
    });
  });
  protected readonly free = computed(() => {
    const scheduler = this.scheduler();
    return scheduler ? freeWindow(scheduler) : undefined;
  });

  public constructor() {
    addIcons({ powerOutline, timeOutline });
  }

  public ngOnInit(): void {
    const uuid = this.way.uuid ?? '';
    this.machine = this.machines.use(uuid, this.destroyRef);
    this.read.set(this.machine?.scheduler);
    void this.reload();
  }

  private async reload(): Promise<void> {
    if (!this.machine) {
      this.status.set('PREPARATION_DEVICE.SANREMO_YOU_ERROR.UNREACHABLE');
      return;
    }
    try {
      await this.machine.readScheduler();
    } catch (error) {
      this.status.set(sanremoErrorKey(error));
    }
  }

  protected async switchTo(on: boolean): Promise<void> {
    const done = await this.change(async () => {
      await this.machine.device.setSchedulerEnabled(on);
      return this.readBack();
    });
    if (!done) {
      this.toggle()?.restore();
    }
  }

  protected async open(
    slot: number,
    window: SanremoSchedulerSlot,
  ): Promise<void> {
    // A write on its way would drop what the sheet hands back.
    if (this.busy()) {
      return;
    }
    const { data, role } = await this.sheet(slot, window);
    if (role === SR_APPLY && data) {
      await this.save(slot, window, data);
    }
  }

  protected async add(slot: number): Promise<void> {
    if (this.busy()) {
      return;
    }
    const { data, role } = await this.sheet(slot, NEW_WINDOW);
    if (role === SR_APPLY && data) {
      await this.save(slot, null, data);
    }
  }

  private sheet(slot: number, window: SanremoSchedulerSlot) {
    return openSrSheet<SanremoSchedulerSlot>(
      this.modalController,
      this.tablet.tablet(),
      SanremoWindowSheetComponent,
      { slot, window },
      this.translate.instant('SANREMO_MACHINE_WINDOW_TITLE', {
        slot,
      }) as string,
    );
  }

  /**
   * Writes the window only if the machine still holds what the sheet
   * started from (`before`, null for a free slot), so nothing set on the
   * machine meanwhile is overwritten unseen.
   */
  private save(
    slot: number,
    before: SanremoSchedulerSlot | null,
    value: SanremoSchedulerSlot,
  ): Promise<boolean> {
    return this.change(async () => {
      await this.machine.readScheduler();
      if (!sameWindow(before, this.held(slot))) {
        return this.text('SANREMO_MACHINE_WINDOW_CHANGED');
      }
      await this.machine.device.setSchedulerSlot(slot, value);
      const unconfirmed = await this.readBack();
      if (unconfirmed) {
        return unconfirmed;
      }
      const held = this.held(slot);
      return this.text(OUTCOME_TEXT[windowOutcome(value, held)], {
        after:
          held &&
          this.text(
            held.after === 'eco'
              ? 'SANREMO_MACHINE_AFTER_ECO'
              : 'SANREMO_MACHINE_AFTER_OFF',
          ),
      });
    });
  }

  /**
   * Reads back after the machine took a write. A failed read is no failed
   * write: it says so instead of undoing what is shown.
   */
  private async readBack(): Promise<string | undefined> {
    try {
      await this.machine.readScheduler();
      return undefined;
    } catch {
      return this.text('SANREMO_MACHINE_SENT_UNCONFIRMED');
    }
  }

  private held(slot: number): SanremoSchedulerSlot | null {
    return this.scheduler()?.slots[slot - 1] ?? null;
  }

  /**
   * Runs a write that reads back itself and says how it went; after an
   * error it says what went wrong and reads what the machine holds.
   */
  private async change(write: () => Promise<string | void>): Promise<boolean> {
    if (!this.machine || this.busy()) {
      return false;
    }
    this.busy.set(true);
    try {
      const message = await write();
      if (message) {
        void this.toast.showInfoToast(message, false);
      }
      return true;
    } catch (error) {
      // The key names what went wrong; the cause stays in the log.
      const key = sanremoErrorKey(error);
      void this.toast.showErrorToast(key);
      await this.reload();
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  protected back(): void {
    void this.way.back();
  }
}

export default SanremoSchedulePage;

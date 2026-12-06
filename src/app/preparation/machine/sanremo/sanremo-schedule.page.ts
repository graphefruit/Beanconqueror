import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  OnInit,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonToggle,
  ModalController,
  NavController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { addOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  SANREMO_SCHEDULER_SLOT_WRITES,
  SANREMO_SCHEDULER_SLOTS,
  sanremoErrorKey,
  SanremoSchedulerSlot,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { TabletLayoutService } from '../../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../../services/uiToast';
import {
  clockText,
  daysText,
  freeWindow,
  scheduleWindows,
} from '../../../../stores/sanremo/sanremo-machine-rules';
import {
  SanremoMachine,
  SanremoMachines,
} from '../../../sanremo/sanremo-machines.service';
import { SrPageHeadComponent } from '../../../sanremo/sr-page-head.component';
import { openSrSheet, SR_APPLY, SR_DELETE } from '../../../sanremo/sr-sheet';
import { appLanguage } from '../../../sanremo/sr-text';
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

/**
 * The scheduler of a Sanremo YOU (concept K9, k9-sr-zeitplan): on or off,
 * its windows, and a window more up to six. The machine keeps all of it;
 * every change is written at once and read back.
 */
@Component({
  selector: 'app-sanremo-schedule-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    SrPageHeadComponent,
    IonContent,
    IonHeader,
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
  ],
  styleUrl: '../../../sanremo/sanremo-page.scss',
  template: `
    <ion-header class="ion-no-border">
      <app-sr-page-head
        [back]="'PREPARATION_DEVICE.TYPE.SANREMO_YOU' | translate"
        (leave)="back()"
      />
    </ion-header>
    <ion-content>
      <h1 class="sr-h1">{{ 'SANREMO_MACHINE_SCHEDULE' | translate }}</h1>
      @if (scheduler(); as current) {
        <ion-list class="bq-rows" inset>
          <ion-item>
            <ion-toggle
              justify="space-between"
              [checked]="current.enabled"
              [disabled]="busy()"
              (ionChange)="switchTo($event)"
            >
              <span class="sr-choice">{{
                'SANREMO_MACHINE_SCHEDULE_SWITCH' | translate
              }}</span>
              <span class="sr-value">{{
                'SANREMO_MACHINE_SCHEDULE_SWITCH_HINT' | translate
              }}</span>
            </ion-toggle>
          </ion-item>
        </ion-list>
        <h2 class="bq-section-title">
          {{ 'SANREMO_MACHINE_WINDOWS' | translate }}
        </h2>
        <ion-list class="bq-rows" inset>
          @for (row of rows(); track row.slot) {
            <ion-item
              button
              detail
              [attr.aria-label]="row.said"
              (click)="open(row.slot, row.value)"
            >
              <ion-label>
                <span class="sr-label">{{ row.title }}</span>
                <span class="sr-value">{{ row.after }}</span>
              </ion-label>
            </ion-item>
          }
          @if (free(); as slot) {
            <ion-item
              button
              class="sr-add"
              [attr.aria-disabled]="!writable()"
              (click)="add(slot)"
            >
              <ion-icon slot="start" name="add-outline" aria-hidden="true" />
              <ion-label>
                <span class="sr-label">{{
                  'SANREMO_MACHINE_ADD_WINDOW' | translate
                }}</span>
                <span class="sr-value">{{
                  'SANREMO_MACHINE_ADD_WINDOW_HINT'
                    | translate: { count: slots }
                }}</span>
              </ion-label>
            </ion-item>
          }
        </ion-list>
        <p class="sr-note">{{ 'SANREMO_MACHINE_SCHEDULE_NOTE' | translate }}</p>
        @if (!writable()) {
          <p class="sr-note">
            {{ 'SANREMO_MACHINE_SCHEDULE_LOCKED' | translate }}
          </p>
        }
      } @else {
        <p class="sr-note" role="status">{{ status() | translate }}</p>
      }
    </ion-content>
  `,
})
export class SanremoSchedulePage implements OnInit {
  private readonly machines = inject(SanremoMachines);
  private readonly navController = inject(NavController);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService);
  private readonly toast = inject(UIToast);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly language = appLanguage();

  /** Window writes wait for a machine that confirmed them (sanremo-api). */
  public readonly writable = input(SANREMO_SCHEDULER_SLOT_WRITES);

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
    addIcons({ addOutline });
  }

  public ngOnInit(): void {
    const uuid = this.route.snapshot.paramMap.get('uuid') ?? '';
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

  protected async switchTo(event: CustomEvent<{ checked: boolean }>) {
    const on = event.detail.checked;
    const done = await this.change(() =>
      this.machine.device.setSchedulerEnabled(on),
    );
    if (!done) {
      // The binding still holds the old value, so it would not set it back.
      (event.target as HTMLIonToggleElement).checked = !on;
    }
  }

  protected async open(
    slot: number,
    window: SanremoSchedulerSlot,
  ): Promise<void> {
    const { data, role } = await this.sheet(slot, window, false);
    if (role === SR_APPLY && data) {
      await this.change(() => this.machine.device.setSchedulerSlot(slot, data));
    } else if (role === SR_DELETE) {
      // A window without days never switches: the slot is free again.
      const deleted = await this.change(() =>
        this.machine.device.setSchedulerSlot(slot, { ...window, days: 0 }),
      );
      if (
        deleted &&
        (await this.toast.showUndoToast('SANREMO_MACHINE_WINDOW_DELETED'))
      ) {
        await this.change(() =>
          this.machine.device.setSchedulerSlot(slot, window),
        );
      }
    }
  }

  protected async add(slot: number): Promise<void> {
    if (!this.writable()) {
      return;
    }
    const { data, role } = await this.sheet(slot, NEW_WINDOW, true);
    if (role === SR_APPLY && data) {
      await this.change(() => this.machine.device.setSchedulerSlot(slot, data));
    }
  }

  private sheet(slot: number, window: SanremoSchedulerSlot, isNew: boolean) {
    return openSrSheet<SanremoSchedulerSlot>(
      this.modalController,
      this.tablet.tablet(),
      SanremoWindowSheetComponent,
      { slot, window, isNew, writable: this.writable() },
      this.translate.instant('SANREMO_MACHINE_WINDOW_TITLE', {
        slot,
      }) as string,
    );
  }

  /** Writes, says what went wrong, and reads back what the machine holds. */
  private async change(write: () => Promise<void>): Promise<boolean> {
    if (!this.machine || this.busy()) {
      return false;
    }
    this.busy.set(true);
    let done = true;
    try {
      await write();
    } catch (error) {
      done = false;
      // The key names what went wrong; the cause stays in the log.
      const message = sanremoErrorKey(error);
      void this.toast.showInfoToast(message);
    }
    await this.reload();
    this.busy.set(false);
    return done;
  }

  protected back(): void {
    this.navController.back();
  }
}

export default SanremoSchedulePage;

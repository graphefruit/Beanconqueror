import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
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
  SANREMO_SCHEDULER_SLOTS,
  sanremoErrorKey,
  SanremoSchedulerSlot,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { HeaderButtonComponent } from '../../../../components/header/header-button.component';
import { HeaderComponent } from '../../../../components/header/header.component';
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
    IonIcon,
    IonItem,
    IonLabel,
    IonList,
    IonToggle,
  ],
  styleUrl: '../../../sanremo/sanremo-page.scss',
  template: `
    <ion-header>
      <app-header [title]="'SANREMO_MACHINE_SCHEDULE' | translate">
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
              [disabled]="busy()"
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
              [disabled]="busy()"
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
  private readonly text = appText();
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly language = appLanguage();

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
    const done = await this.change(async () => {
      await this.machine.device.setSchedulerEnabled(on);
      return this.readBack();
    });
    if (!done) {
      // The binding still holds the old value, so it would not set it back.
      (event.target as HTMLIonToggleElement).checked = !on;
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
    this.navController.back();
  }
}

export default SanremoSchedulePage;

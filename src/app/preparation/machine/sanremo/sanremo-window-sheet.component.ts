import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonFooter,
  IonHeader,
  IonIcon,
  IonItem,
  IonList,
  IonRadio,
  IonRadioGroup,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { closeOutline, trashOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  SanremoSchedulerEnd,
  SanremoSchedulerSlot,
} from '../../../../classes/preparationDevice/sanremo/sanremo-api';
import { clockText } from '../../../../stores/sanremo/sanremo-machine-rules';
import { closeSrSheet, SR_APPLY, SR_DELETE } from '../../../sanremo/sr-sheet';
import { appLanguage } from '../../../sanremo/sr-text';

/**
 * One window of the scheduler (concept K9, k9-sr-fenster): switch on and
 * off at the time of the system's picker, the days, and what the machine
 * does afterwards. Save closes with the window, Delete with SR_DELETE; the
 * schedule page writes it. Until a machine has confirmed what the windows
 * mean, the sheet only shows them (`writable` false).
 */
@Component({
  selector: 'app-sanremo-window-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonButton,
    IonButtons,
    IonContent,
    IonFooter,
    IonHeader,
    IonIcon,
    IonItem,
    IonList,
    IonRadio,
    IonRadioGroup,
    IonToolbar,
  ],
  styleUrls: [
    '../../../sanremo/sr-sheet.scss',
    './sanremo-window-sheet.component.scss',
  ],
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="sr-sheet-head">
        <ion-buttons slot="start">
          <ion-button
            [attr.aria-label]="'CLOSE' | translate"
            (click)="close($event.target)"
          >
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <h1 class="sr-sheet-title">
          {{ 'SANREMO_MACHINE_WINDOW_TITLE' | translate: { slot: slot() } }}
        </h1>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="sr-body">
        <ion-list class="bq-rows" inset>
          <ion-item>
            <label class="time-row">
              <span class="sr-label">{{
                'SANREMO_MACHINE_WINDOW_ON' | translate
              }}</span>
              <input
                type="time"
                data-sr-focus
                required
                [value]="on()"
                [disabled]="!writable()"
                (change)="on.set(timeOf($event))"
              />
            </label>
          </ion-item>
          <ion-item>
            <label class="time-row">
              <span class="sr-label">{{
                'SANREMO_MACHINE_WINDOW_OFF' | translate
              }}</span>
              <input
                type="time"
                required
                [value]="off()"
                [disabled]="!writable()"
                (change)="off.set(timeOf($event))"
              />
            </label>
          </ion-item>
        </ion-list>
        <p class="bq-fgroup-title" id="sanremo-window-days">
          {{ 'SANREMO_MACHINE_DAYS' | translate }}
        </p>
        <div class="days" role="group" aria-labelledby="sanremo-window-days">
          @for (day of dayChips(); track day.index) {
            <button
              type="button"
              class="day"
              [attr.aria-pressed]="day.on"
              [attr.aria-label]="day.name"
              [disabled]="!writable()"
              (click)="toggleDay(day.index)"
            >
              {{ day.short }}
            </button>
          }
        </div>
        <h2 class="bq-section-title" id="sanremo-window-after">
          {{ 'SANREMO_MACHINE_AFTER' | translate }}
        </h2>
        <ion-list class="bq-rows" inset>
          <ion-radio-group
            aria-labelledby="sanremo-window-after"
            [value]="after()"
            (ionChange)="after.set($event.detail.value)"
          >
            <ion-item>
              <ion-radio
                value="eco"
                justify="start"
                labelPlacement="end"
                [disabled]="!writable()"
              >
                <span class="sr-choice">{{
                  'SANREMO_MACHINE_AFTER_ECO' | translate
                }}</span>
                <span class="sr-value">{{
                  'SANREMO_MACHINE_AFTER_ECO_HINT' | translate
                }}</span>
              </ion-radio>
            </ion-item>
            <ion-item>
              <ion-radio
                value="off"
                justify="start"
                labelPlacement="end"
                [disabled]="!writable()"
                >{{ 'SANREMO_MACHINE_AFTER_OFF' | translate }}</ion-radio
              >
            </ion-item>
          </ion-radio-group>
        </ion-list>
        @if (!writable()) {
          <p class="sr-note">
            {{ 'SANREMO_MACHINE_SCHEDULE_LOCKED' | translate }}
          </p>
        } @else if (blank()) {
          <p class="sr-note" role="status">
            {{ 'SANREMO_MACHINE_WINDOW_NO_DAYS' | translate }}
          </p>
        }
      </div>
    </ion-content>
    @if (writable()) {
      <ion-footer class="ion-no-border">
        <div class="sr-foot">
          @if (!isNew()) {
            <ion-button
              class="bq-text danger"
              fill="clear"
              (click)="remove($event.target)"
            >
              <ion-icon slot="start" name="trash-outline" aria-hidden="true" />
              {{ 'DELETE' | translate }}
            </ion-button>
          }
          <ion-button
            class="bq-primary main"
            color="accent"
            [disabled]="blank()"
            (click)="save($event.target)"
          >
            {{ 'SAVE' | translate }}
          </ion-button>
        </div>
      </ion-footer>
    }
  `,
})
export class SanremoWindowSheetComponent {
  private readonly translate = inject(TranslateService);
  private readonly language = appLanguage();

  /** 1 to 6. */
  public readonly slot = input.required<number>();
  public readonly window = input.required<SanremoSchedulerSlot>();
  public readonly isNew = input(false);
  public readonly writable = input(false);

  protected readonly on = linkedSignal(() =>
    clockText(this.window().onHour, this.window().onMinute),
  );
  protected readonly off = linkedSignal(() =>
    clockText(this.window().offHour, this.window().offMinute),
  );
  protected readonly days = linkedSignal(() => this.window().days);
  protected readonly after = linkedSignal<SanremoSchedulerEnd>(
    () => this.window().after,
  );
  protected readonly blank = computed(
    () => this.days() === 0 || !this.on() || !this.off(),
  );
  protected readonly dayChips = computed(() => {
    this.language();
    const short = (
      this.translate.instant('SANREMO_MACHINE_DAY_NAMES') as string
    ).split(',');
    const long = new Intl.DateTimeFormat(this.language(), { weekday: 'long' });
    // 5 January 2026 was a Monday.
    return short.map((name, index) => ({
      index,
      short: name,
      name: long.format(new Date(2026, 0, 5 + index)),
      on: (this.days() & (1 << index)) !== 0,
    }));
  });

  public constructor() {
    addIcons({ closeOutline, trashOutline });
  }

  protected timeOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected toggleDay(index: number): void {
    this.days.update((days) => days ^ (1 << index));
  }

  protected close(from: EventTarget | null): void {
    void closeSrSheet(from);
  }

  protected remove(from: EventTarget | null): void {
    void closeSrSheet(from, undefined, SR_DELETE);
  }

  protected save(from: EventTarget | null): void {
    const [onHour, onMinute] = this.on().split(':').map(Number);
    const [offHour, offMinute] = this.off().split(':').map(Number);
    const value: SanremoSchedulerSlot = {
      onHour,
      onMinute,
      offHour,
      offMinute,
      days: this.days(),
      after: this.after(),
    };
    void closeSrSheet(from, value, SR_APPLY);
  }
}

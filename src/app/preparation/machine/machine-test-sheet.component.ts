import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonButtons,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonSpinner,
  IonTitle,
  IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  closeOutline,
  ellipseOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { MachineLink } from '../../../services/machine-link.service';
import { DeepReadonly } from '../../../stores/core/read-only';
import { closeMachineSheet } from './machine-sheet';

/** What the second step of the test reads: values, profiles or the last shot. */
export type TestReading = 'values' | 'profiles' | 'shot';

export type TestStepState = 'waiting' | 'running' | 'done' | 'failed';

const READING_KEYS: Record<TestReading, string> = {
  values: 'PREPARATION_MACHINE_TEST_VALUES',
  profiles: 'PREPARATION_MACHINE_TEST_PROFILES',
  shot: 'PREPARATION_MACHINE_TEST_LAST_SHOT',
};

const STATE_KEYS: Record<TestStepState, string> = {
  waiting: 'PREPARATION_MACHINE_STEP_WAITING',
  running: 'PREPARATION_MACHINE_STEP_RUNNING',
  done: 'PREPARATION_MACHINE_STEP_DONE',
  failed: 'PREPARATION_MACHINE_STEP_FAILED',
};

const STATE_ICONS: Record<Exclude<TestStepState, 'running'>, string> = {
  waiting: 'ellipse-outline',
  done: 'checkmark-outline',
  failed: 'warning-outline',
};

/**
 * "Test: {machine}": reads whether the machine answers and then what it
 * reports, sends it no command and stores nothing. Runs when it opens and
 * again on "Once more"; a screen reader hears the start and the result only.
 */
@Component({
  selector: 'app-machine-test-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    IonHeader,
    IonToolbar,
    IonButtons,
    IonButton,
    IonIcon,
    IonTitle,
    IonContent,
    IonSpinner,
  ],
  styleUrl: './machine-test-sheet.component.scss',
  template: `
    <ion-header>
      <ion-toolbar class="bq-head m-sheet-head">
        <ion-buttons slot="start">
          <ion-button [attr.aria-label]="'CLOSE' | translate" (click)="close()">
            <ion-icon
              slot="icon-only"
              name="close-outline"
              aria-hidden="true"
            />
          </ion-button>
        </ion-buttons>
        <ion-title>
          <span role="heading" aria-level="1">{{
            'PREPARATION_MACHINE_TEST_TITLE' | translate: { name: name() }
          }}</span>
        </ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ul [attr.aria-label]="'PREPARATION_MACHINE_TEST_STEPS' | translate">
        @for (step of steps(); track step.key) {
          <li>
            @if (step.state === 'running') {
              <ion-spinner name="crescent" aria-hidden="true" />
            } @else {
              <ion-icon [name]="step.icon" aria-hidden="true" />
            }
            <span>
              {{ step.key | translate }}
              @if (step.detail) {
                · <b>{{ step.detail }}</b>
              }
              <span class="visually-hidden"
                >, {{ step.stateKey | translate }}</span
              >
            </span>
          </li>
        }
      </ul>
      <p class="m-intro">
        {{ 'PREPARATION_MACHINE_TEST_READ_ONLY' | translate }}
      </p>
      <div class="m-btnrow">
        <button
          type="button"
          class="m-outline"
          [attr.aria-disabled]="running()"
          (click)="run()"
        >
          {{
            (running()
              ? 'PREPARATION_MACHINE_TEST_RUNNING'
              : 'PREPARATION_MACHINE_TEST_AGAIN'
            ) | translate
          }}
        </button>
      </div>
    </ion-content>
  `,
})
export class MachineTestSheetComponent {
  private readonly link = inject(MachineLink);
  private readonly announcer = inject(Announcer);
  private readonly translate = inject(TranslateService);
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly name = input.required<string>();
  public readonly reading = input.required<TestReading>();

  private readonly reach = signal<TestStepState>('waiting');
  private readonly read = signal<TestStepState>('waiting');
  private readonly detail = signal('');
  protected readonly running = computed(
    () => this.reach() === 'running' || this.read() === 'running',
  );

  protected readonly steps = computed(() =>
    [
      {
        key: 'PREPARATION_MACHINE_TEST_REACHABLE',
        state: this.reach(),
        detail: '',
      },
      {
        key: READING_KEYS[this.reading()],
        state: this.read(),
        detail: this.detail(),
      },
    ].map((step) => ({
      ...step,
      stateKey: STATE_KEYS[step.state],
      icon: step.state === 'running' ? '' : STATE_ICONS[step.state],
    })),
  );

  public constructor() {
    addIcons({
      closeOutline,
      checkmarkOutline,
      ellipseOutline,
      warningOutline,
    });
    queueMicrotask(() => void this.run());
  }

  /** Runs both steps; the second only when the machine answers. */
  public async run(): Promise<void> {
    if (this.running()) {
      return;
    }
    this.say('PREPARATION_MACHINE_TEST_STARTED');
    this.detail.set('');
    this.read.set('waiting');
    this.reach.set('running');
    const answer = await this.link.reachable(this.preparation());
    if (answer !== 'ok') {
      this.reach.set('failed');
      this.say('PREPARATION_MACHINE_TEST_FAILED_REACH');
      return;
    }
    this.reach.set('done');
    this.read.set('running');
    const detail = await this.reportOf(this.reading());
    if (detail === undefined) {
      this.read.set('failed');
      this.detail.set(this.text('PREPARATION_MACHINE_TEST_NOTHING'));
      this.say('PREPARATION_MACHINE_TEST_FAILED_VALUES');
      return;
    }
    this.read.set('done');
    this.detail.set(detail);
    this.say('PREPARATION_MACHINE_TEST_PASSED');
  }

  /** What the machine reported, as shown after the step; undefined for nothing. */
  private async reportOf(reading: TestReading): Promise<string | undefined> {
    const preparation = this.preparation();
    const language = this.translate.getCurrentLang() || 'en';
    switch (reading) {
      case 'values': {
        const values = await this.link.readValues(preparation);
        return values
          ? this.text('PREPARATION_MACHINE_TEST_VALUES_SHOWN', {
              pressure: `${new Intl.NumberFormat(language, {
                minimumFractionDigits: 1,
                maximumFractionDigits: 1,
              }).format(values.pressure)}\u00a0bar`,
              temperature: `${new Intl.NumberFormat(language, {
                maximumFractionDigits: 0,
              }).format(values.temperature)}\u00a0°C`,
            })
          : undefined;
      }
      case 'profiles': {
        const count = await this.link.profileCount(preparation);
        return count === undefined ? undefined : String(count);
      }
      default:
        return (await this.link.lastShotReadable(preparation)) ? '' : undefined;
    }
  }

  private text(key: string, params?: Record<string, string>): string {
    return this.translate.instant(key, params) as string;
  }

  private say(key: string): void {
    this.announcer.announce(this.text(key));
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}

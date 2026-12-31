import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonContent, IonModalToken } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { SheetEdgeComponent } from '../../../components/ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../../components/ui/sheet-head/sheet-head.component';
import {
  StepListComponent,
  StepState,
} from '../../../components/ui/step-list/step-list.component';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appText } from '../../../services/i18n/app-language';
import { MachineLink } from '../../../services/machine-link.service';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import { closeMachineSheet } from './machine-sheet';

/** What the second step of the test reads: values, profiles or the last shot. */
export type TestReading = 'values' | 'profiles' | 'shot';

export type TestStepState = Exclude<StepState, 'notRun'>;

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
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
    IonContent,
    StepListComponent,
  ],
  styleUrl: './machine-test-sheet.component.scss',
  template: `
    <app-sheet-head
      [title]="'PREPARATION_MACHINE_TEST_TITLE' | translate: { name: name() }"
      (closed)="close()"
    />
    <ion-content>
      <app-sheet-edge />
      <app-step-list
        look="icons"
        [label]="'PREPARATION_MACHINE_TEST_STEPS' | translate"
        [steps]="steps()"
      />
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
  private readonly text = appText();
  private readonly hostModal = inject(IonModalToken, { optional: true });

  public readonly preparation = input.required<DeepReadonly<IPreparation>>();
  public readonly name = input.required<string>();
  public readonly reading = input.required<TestReading>();

  private readonly reach = signal<TestStepState>('waiting');
  private readonly read = signal<TestStepState>('waiting');
  private readonly reachDetail = signal('');
  private readonly detail = signal('');
  protected readonly running = computed(
    () => this.reach() === 'running' || this.read() === 'running',
  );

  protected readonly steps = computed(() =>
    [
      {
        key: 'PREPARATION_MACHINE_TEST_REACHABLE',
        state: this.reach(),
        detail: this.reachDetail(),
      },
      {
        key: READING_KEYS[this.reading()],
        state: this.read(),
        detail: this.detail(),
      },
    ].map((step) => ({ ...step, stateKey: STATE_KEYS[step.state] })),
  );

  public constructor() {
    queueMicrotask(() => void this.run());
  }

  /** Runs both steps; the second only when the machine answers. */
  public async run(): Promise<void> {
    if (this.running()) {
      return;
    }
    this.say('PREPARATION_MACHINE_TEST_STARTED');
    this.detail.set('');
    this.reachDetail.set('');
    this.read.set('waiting');
    this.reach.set('running');
    const answer = await this.link.reachable(this.preparation());
    if (answer !== 'ok') {
      this.reach.set('failed');
      if (answer === 'blocked') {
        this.reachDetail.set(this.text('LOCAL_NETWORK_REFUSED_TITLE'));
        this.say('LOCAL_NETWORK_REFUSED_TITLE');
        return;
      }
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
              pressure: `${numberText(values.pressure, language, { min: 1, max: 1 })}\u00a0bar`,
              temperature: `${numberText(values.temperature, language, { max: 0 })}\u00a0°C`,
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

  private say(key: string): void {
    this.announcer.announce(this.text(key));
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}

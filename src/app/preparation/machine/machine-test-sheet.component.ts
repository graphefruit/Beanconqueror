import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  signal,
} from '@angular/core';

import { IonContent, IonModalToken } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Subscription, timer } from 'rxjs';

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
import {
  BluetoothValues,
  MachineReading,
  TEMPERATURE_MS,
} from '../../../services/move2-reading';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  machinePageSections,
  MachineReport,
} from '../../../stores/preparations/machine-rules';
import { closeMachineSheet } from './machine-sheet';

export type TestStepState = Exclude<StepState, 'notRun'>;

const READING_KEYS: Record<MachineReport, string> = {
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
        [label]="'PREPARATION_MACHINE_TEST_STEPS' | translate"
        [steps]="steps()"
      />
      <p class="aside">
        {{ 'PREPARATION_MACHINE_TEST_READ_ONLY' | translate }}
      </p>
      <button
        type="button"
        class="bq-outline-pill again"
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
  public readonly reading = input.required<MachineReport>();

  private readonly reach = signal<TestStepState>('waiting');
  private readonly read = signal<TestStepState>('waiting');
  private readonly reachDetail = signal('');
  private readonly detail = signal('');
  protected readonly running = computed(
    () => this.reach() === 'running' || this.read() === 'running',
  );

  /** What to look at first where it does not answer. */
  private readonly questionKey = computed(() =>
    machinePageSections(this.preparation().connectedPreparationDevice.type)
      .link === 'bluetooth'
      ? 'MACHINE_CONNECT.TEST_ON_AND_NEARBY'
      : 'MACHINE_CONNECT.TEST_ON_AND_SAME_WIFI',
  );

  protected readonly steps = computed(() =>
    [
      {
        key: 'PREPARATION_MACHINE_TEST_REACHABLE',
        state: this.reach(),
        detail: this.reachDetail(),
        details: [
          this.text(this.questionKey()),
          this.text('LOCAL_NETWORK_REFUSED_TITLE'),
        ],
      },
      {
        key: READING_KEYS[this.reading()],
        state: this.read(),
        detail: this.detail(),
        details: [
          this.text('PREPARATION_MACHINE_TEST_NOTHING'),
          ...(this.reading() === 'values'
            ? [this.valuesText({ pressure: 10, temperature: 100 })]
            : []),
        ],
      },
    ].map((step) => ({
      ...step,
      stateKey: STATE_KEYS[step.state],
      stateKeys: Object.values(STATE_KEYS),
    })),
  );

  private bluetooth?: Subscription;

  public constructor() {
    queueMicrotask(() => void this.run());
    inject(DestroyRef).onDestroy(() => this.bluetooth?.unsubscribe());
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
    const { type } = this.preparation().connectedPreparationDevice;
    if (machinePageSections(type).link === 'bluetooth') {
      this.readOverBluetooth();
      return;
    }
    const answer = await this.link.reachable(this.preparation());
    if (answer !== 'ok') {
      if (answer === 'blocked') {
        this.reach.set('failed');
        this.reachDetail.set(this.text('LOCAL_NETWORK_REFUSED_TITLE'));
        this.say('LOCAL_NETWORK_REFUSED_TITLE');
        return;
      }
      this.notReached();
      return;
    }
    this.reach.set('done');
    this.read.set('running');
    this.reported(await this.reportOf(this.reading()));
  }

  private notReached(): void {
    this.reach.set('failed');
    this.reachDetail.set(this.text(this.questionKey()));
    this.say('PREPARATION_MACHINE_TEST_FAILED_REACH');
  }

  /** The end of the second step; undefined where nothing came. */
  private reported(detail: string | undefined): void {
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

  /**
   * One connection for both steps. The temperature comes apart from the
   * pressure, so it gets a moment more.
   */
  private readOverBluetooth(): void {
    const reading = new Subscription();
    this.bluetooth = reading;
    let values: BluetoothValues | undefined;
    const end = () => {
      reading.unsubscribe();
      this.reported(values && this.valuesText(values));
    };
    const follow = (now: MachineReading) => {
      switch (now.state) {
        case 'connecting':
          return;
        case 'linked':
          this.reach.set('done');
          this.read.set('running');
          return;
        case 'failed':
          this.notReached();
          return;
        case 'connected':
          if (!values) {
            reading.add(timer(TEMPERATURE_MS).subscribe(end));
          }
          values = now.values;
          if (values.temperature !== undefined) {
            end();
          }
          return;
        default:
          end();
      }
    };
    reading.add(this.link.connectToRead(this.preparation()).subscribe(follow));
  }

  /** What the machine reported, as shown after the step; undefined for nothing. */
  private async reportOf(reading: MachineReport): Promise<string | undefined> {
    const preparation = this.preparation();
    switch (reading) {
      case 'values': {
        const values = await this.link.readValues(preparation);
        return values && this.valuesText(values);
      }
      case 'profiles': {
        const count = await this.link.profileCount(preparation);
        return count === undefined ? undefined : String(count);
      }
      default:
        return (await this.link.lastShotReadable(preparation)) ? '' : undefined;
    }
  }

  private valuesText({ pressure, temperature }: BluetoothValues): string {
    const language = this.translate.getCurrentLang() || 'en';
    return this.text('PREPARATION_MACHINE_TEST_VALUES_SHOWN', {
      pressure: `${numberText(pressure, language, { min: 1, max: 1 })}\u00a0bar`,
      temperature:
        temperature === undefined
          ? '–'
          : `${numberText(temperature, language, { max: 0 })}\u00a0°C`,
    });
  }

  private say(key: string): void {
    this.announcer.announce(this.text(key));
  }

  protected close(): void {
    void closeMachineSheet(this.hostModal);
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkCircleOutline,
  ellipseOutline,
  removeOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { AppNumberPipe } from '../../../pipes/app-number';
import { BusyMarkComponent } from '../busy-mark/busy-mark.component';
import { largeTextOfApp } from '../cell-grid/large-text';
import { RestBarComponent } from '../rest-bar/rest-bar.component';

export type StepState = 'waiting' | 'running' | 'done' | 'failed' | 'notRun';

/** A step of a process that runs while a sheet or page waits. */
export interface StepRow {
  /** The key of the name of the step. */
  readonly key: string;
  readonly state: StepState;
  /** The key of the word for the state; empty for none. */
  readonly stateKey: string;
  /** The keys of all it may say there: the longest has its room from the start. */
  readonly stateKeys?: readonly string[];
  /** A value the step found, below its name. */
  readonly detail?: string;
  /** What it may find: the highest of them has its room from the start, so nothing moves. */
  readonly details?: readonly string[];
  /** How far the step is; shown while it runs. */
  readonly count?: { readonly done: number; readonly total: number };
}

const ICONS: Readonly<Record<Exclude<StepState, 'running'>, string>> = {
  waiting: 'ellipse-outline',
  done: 'checkmark-circle-outline',
  failed: 'warning-outline',
  notRun: 'remove-outline',
};

/**
 * The steps of a process and how far each is: a sign, the name and the word for the state at
 * the end of the line, below the name where both find no room. Its lines go from edge to
 * edge, so it fills its card or sheet.
 */
@Component({
  selector: 'app-step-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonIcon,
    AppNumberPipe,
    BusyMarkComponent,
    RestBarComponent,
  ],
  host: {
    '[class.large-text]': 'largeText()',
  },
  styleUrl: './step-list.component.scss',
  template: `
    <!-- WebKit takes a list without markers for none, unless it has its role. -->
    <ol role="list" [attr.aria-label]="label()">
      @for (step of rows(); track step.key) {
        <li [class]="step.state">
          @if (step.icon) {
            <ion-icon [name]="step.icon" aria-hidden="true" />
          } @else {
            <app-busy-mark />
          }
          <!-- The spaces keep its parts words of their own for screen readers. -->
          <span class="words">
            <span
              class="step"
              [attr.data-text]="step.stateKeys ? (step.key | translate) : null"
              ><span>{{ step.key | translate }}</span></span
            >&ngsp;
            @if (step.stateKey) {
              <span class="state"
                ><span>{{ step.stateKey | translate }}</span>
                @for (key of step.stateKeys; track key) {
                  <span
                    class="room"
                    aria-hidden="true"
                    [attr.data-text]="key | translate"
                  ></span>
                }</span
              >&ngsp;
            }
          </span>
          @if (step.count; as count) {
            <div class="count">
              <span dir="ltr"
                ><span class="bq-figure">{{ count.done | appNumber }}</span> /
                {{ count.total | appNumber }}</span
              >
              <app-rest-bar [value]="count.done / count.total" />
            </div>
          }
          @if (step.detail || step.details) {
            <span class="found">
              @if (step.detail) {
                <!-- "0.0 bar" is not turned round in a line from right to left. -->
                <span class="detail"
                  ><bdi>{{ step.detail }}</bdi></span
                >
              }
              @for (text of step.details; track text) {
                <span class="room" aria-hidden="true">{{ text }}</span>
              }
            </span>
          }
        </li>
      }
    </ol>
  `,
})
export class StepListComponent {
  public readonly steps = input.required<readonly StepRow[]>();
  /** The name of the list, where no heading names it. */
  public readonly label = input<string | null>(null);

  protected readonly largeText = largeTextOfApp();
  protected readonly rows = computed(() =>
    this.steps().map((step) => ({
      ...step,
      icon: step.state === 'running' ? undefined : ICONS[step.state],
      count:
        step.state === 'running' && step.count?.total ? step.count : undefined,
    })),
  );

  public constructor() {
    addIcons({
      checkmarkCircleOutline,
      ellipseOutline,
      removeOutline,
      warningOutline,
    });
  }
}

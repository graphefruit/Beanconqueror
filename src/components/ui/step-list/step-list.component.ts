import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonIcon, IonSpinner } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  checkmarkOutline,
  ellipseOutline,
  warningOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

export type StepState = 'waiting' | 'running' | 'done' | 'failed' | 'notRun';

/** A step of a process that runs while a sheet or page waits. */
export interface StepRow {
  /** The key of the name of the step. */
  readonly key: string;
  readonly state: StepState;
  /** The key of the word for the state; empty for none. */
  readonly stateKey: string;
  /** A value the step found, after its name. */
  readonly detail?: string;
  /** How far a running step is, after its state. */
  readonly count?: { readonly done: number; readonly total: number };
}

/**
 * The steps of a process and how far each is, as a list: `stacked` with the
 * state below the name (import of a backup), `icons` with a symbol and the
 * state for screen readers only (machine test), `row` with the state at the
 * end of the line and the running one in the accent (AI import).
 */
@Component({
  selector: 'app-step-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon, IonSpinner],
  host: {
    '[class.look-stacked]': "look() === 'stacked'",
    '[class.look-icons]': "look() === 'icons'",
    '[class.look-row]': "look() === 'row'",
  },
  styleUrl: './step-list.component.scss',
  template: `
    <ol [attr.aria-label]="label()">
      @for (step of steps(); track step.key) {
        <li>
          @switch (look()) {
            @case ('icons') {
              @if (step.state === 'running') {
                <ion-spinner name="crescent" aria-hidden="true" />
              } @else {
                <ion-icon [name]="icons[step.state]" aria-hidden="true" />
              }
              <span>
                {{ step.key | translate }}
                @if (step.detail) {
                  · <b>{{ step.detail }}</b>
                }
                @if (step.stateKey) {
                  <span class="visually-hidden"
                    >, {{ step.stateKey | translate }}</span
                  >
                }
              </span>
            }
            @default {
              <!-- The space keeps step and state two words for screen readers. -->
              <span class="step">{{ step.key | translate }}</span>&ngsp;
              @if (step.stateKey) {
                <span
                  class="state"
                  [class.failed]="step.state === 'failed'"
                  [class.running]="step.state === 'running'"
                >
                  {{ step.stateKey | translate }}
                  @if (step.count; as count) {
                    · {{ count.done }} / {{ count.total }}
                  }
                </span>
              }
            }
          }
        </li>
      }
    </ol>
  `,
})
export class StepListComponent {
  public readonly steps = input.required<readonly StepRow[]>();
  public readonly look = input<'stacked' | 'icons' | 'row'>('stacked');
  /** The name of the list, where no heading names it. */
  public readonly label = input<string | null>(null);

  protected readonly icons: Readonly<Record<StepState, string>> = {
    waiting: 'ellipse-outline',
    running: '',
    done: 'checkmark-outline',
    failed: 'warning-outline',
    notRun: 'ellipse-outline',
  };

  public constructor() {
    addIcons({ checkmarkOutline, ellipseOutline, warningOutline });
  }
}

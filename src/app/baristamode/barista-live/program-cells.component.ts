import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { appLanguage, appText } from '../../../services/i18n/app-language';
import type { ProgramCell } from '../../../stores/baristamode/barista-view-rules';
import { AppClock } from '../../../stores/core/app-clock';
import type { StopEntry } from '../../../stores/preparations/machine-rules';
import { programTexts } from './barista-texts';

let nextId = 0;

/**
 * The weights at which the programs of the machine stop, each as a key to its sheet. Large they
 * lead the page, on its dark head, with how the last shot of each has hit and how its lag does.
 * Small they are a card, to set the next shot right after one.
 */
@Component({
  selector: 'app-program-cells',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon, TranslatePipe],
  styleUrls: [
    './program-cells.component.scss',
    './program-cells-large.scss',
    './program-cells-small.scss',
  ],
  host: { '[class.small]': 'isSmall()' },
  template: `
    <h2 [id]="titleId">
      @if (isSmall()) {
        <ion-icon name="beanconqueror-nodo-kitchen-scale" aria-hidden="true" />
      }
      {{ 'PREPARATION_MACHINE_STOP_AT_WEIGHT' | translate }}
    </h2>
    <div class="programs" role="group" [attr.aria-labelledby]="titleId">
      @for (program of programs(); track program.name) {
        <button
          type="button"
          aria-haspopup="dialog"
          [attr.aria-label]="program.said"
          (click)="opened.emit(program.stop)"
        >
          <span class="top">
            <span class="name"
              >{{ program.name
              }}<ion-icon name="chevron-forward-outline" aria-hidden="true"
            /></span>
            @if (program.last; as last) {
              <span class="last"
                >{{ last.when }}
                <span class="miss bq-figure">{{ last.miss }}</span></span
              >
            } @else if (program.called) {
              <span class="last">{{ program.called }}</span>
            }
          </span>
          @if (program.target) {
            <span class="target bq-figure" [class.quiet]="!weighs()"
              >{{ program.target }}<small> g</small></span
            >
          } @else {
            <span class="target off">{{
              'PREPARATION_MACHINE_STOP_OFF' | translate
            }}</span>
          }
          @if (program.lag; as lag) {
            <span class="lag"
              >{{ 'PREPARATION_MACHINE_LAG' | translate }}
              <span class="state" [class.open]="!lag.isSettled">{{
                lag.text
              }}</span></span
            >
          }
        </button>
      }
    </div>
  `,
})
export class ProgramCellsComponent {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly today = inject(AppClock).today;

  /** See programCells(). */
  public readonly cells = input.required<readonly ProgramCell[]>();
  public readonly size = input<'large' | 'small'>('large');
  /** Whether a scale weighs the shots: without one the app stops none. */
  public readonly weighs = input(true);
  /** The sheet of this one is to open. */
  public readonly opened = output<StopEntry>();

  protected readonly titleId = `program-cells-${nextId++}`;
  protected readonly isSmall = computed(() => this.size() === 'small');
  protected readonly programs = computed(() => {
    const words = {
      t: this.t,
      language: this.language(),
      today: this.today(),
    };
    return this.cells().map((cell) => {
      const texts = programTexts(cell, this.weighs(), words);
      const { name, target, said } = texts;
      return {
        ...(this.isSmall() ? { name, target, said } : texts),
        stop: cell.stop,
      };
    });
  });

  public constructor() {
    addIcons({ chevronForwardOutline });
  }
}

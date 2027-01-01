import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../../components/ui/cell-grid/large-text';
import { DetailGroupComponent } from '../../components/ui/detail/detail-group.component';
import { SentenceComponent } from '../../components/ui/sentence/sentence.component';
import { Sentence } from '../../interfaces/i18n/sentence';

/** Something a device reports: a number, or a word for it. */
export interface ReportRow {
  readonly key: string;
  readonly value: Sentence;
  /** The value as a screen reader says it, where that is not as it is shown. */
  readonly said?: string;
  /** The key of a line below; empty for one that only keeps its room. */
  readonly hint?: string;
}

/**
 * What a device reports now, by which the user sees that it is the right one,
 * in the last step of connecting it. Once it is lost the user can try again.
 */
@Component({
  selector: 'app-reported-values',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.large-text]': 'largeText()' },
  imports: [TranslatePipe, DetailGroupComponent, SentenceComponent],
  styleUrl: './reported-values.component.scss',
  template: `
    <app-detail-group rows [icon]="icon()" [heading]="heading() | translate">
      @for (row of rows(); track row.key) {
        <div class="entry">
          <span class="words">{{ row.key | translate }}</span>
          <span class="value">
            @if (row.said) {
              <span class="visually-hidden">{{ row.said }}</span>
            }
            <app-sentence
              [text]="row.value"
              [attr.aria-hidden]="row.said ? 'true' : null"
            />
          </span>
          @if (row.hint) {
            <span class="hint">{{ row.hint | translate }}</span>
          } @else if (row.hint === '') {
            <span class="hint">&nbsp;</span>
          }
        </div>
      }
      <ng-content />
      @if (isLost()) {
        <div class="part below">
          <button
            type="button"
            class="bq-outline-pill bq-outline-pill-key"
            (click)="retried.emit()"
          >
            {{ 'BLUETOOTH_DEVICE_CHOOSER.TRY_AGAIN' | translate }}
          </button>
        </div>
      } @else if (note()) {
        <p class="note below">{{ note() | translate }}</p>
      }
    </app-detail-group>
  `,
})
export class ReportedValuesComponent {
  public readonly rows = input.required<readonly ReportRow[]>();
  public readonly icon = input('beanconqueror-nodo-gauge');
  /** The key of its heading. */
  public readonly heading = input('MACHINE_CONNECT.TELLS_NOW');
  /** The key of a sentence below them; anything else there is the content. */
  public readonly note = input('');
  public readonly isLost = input(false);
  public readonly retried = output();

  protected readonly largeText = largeTextOfApp();
}

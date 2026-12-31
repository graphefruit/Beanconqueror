import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import type { Sentence } from '../../../../interfaces/i18n/sentence';
import { SentenceComponent } from '../../../ui/sentence/sentence.component';

/**
 * The name of a value, behind a dash in the colour of its line: the chart of a running brew
 * has no legend of its own.
 */
@Component({
  selector: 'app-line-name',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SentenceComponent],
  template: `
    @if (color(); as color) {
      <i [style.background]="color"></i>
    }
    <app-sentence [text]="text()" />
  `,
  styles: `
    :host {
      display: flex;
      align-items: baseline;
      min-width: 0;
    }

    i {
      flex: none;
      inline-size: var(--dash, calc(var(--bq-space-1) * 3.5));
      block-size: 3px;
      margin-inline-end: var(--dash-gap, calc(var(--bq-space-1) * 1.5));
      border-radius: 1.5px;
      forced-color-adjust: none;
      translate: 0 -0.24em;
    }

    app-sentence {
      min-width: 0;
      overflow-wrap: break-word;
    }
  `,
})
export class LineNameComponent {
  public readonly text = input.required<Sentence>();
  /** Left out where the chart shows no such line. */
  public readonly color = input<string>();
}

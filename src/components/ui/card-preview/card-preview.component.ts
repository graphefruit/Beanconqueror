import {
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import {
  CARD_GROUP_NAMES,
  CARD_LEVELS,
  CardLevel,
} from '../../../interfaces/parameter/iCardLevel';
import { SegmentComponent } from '../segment/segment.component';

/** The views the preview can show, smallest first. */
const LEVELS = CARD_LEVELS.map((level) => ({
  value: level,
  label: CARD_GROUP_NAMES[level],
}));

/**
 * The preview of a list card, only to look at: what it answers as its title,
 * the view chosen with the segment, a note when it shows
 * examples instead of an entry, and the card (the content) with its own
 * margins. A card of examples carries the class `bq-sample-card`.
 */
@Component({
  selector: 'app-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, SegmentComponent],
  styleUrl: './card-preview.component.scss',
  template: `
    <section [attr.aria-labelledby]="headId()">
      <h2 class="bq-section-title" [id]="headId()">
        {{ 'FIELDS_CARD_QUESTION' | translate }}
      </h2>
      <app-segment
        class="levels"
        label="CARD_PREVIEW_LEVEL"
        [options]="levels"
        [(value)]="level"
      />
      @if (sample()) {
        <p class="sample">{{ sample() }}</p>
      }
      <div class="card">
        <ng-content />
      </div>
    </section>
  `,
})
export class CardPreviewComponent {
  /** Id of the title, which names the preview. */
  public readonly headId = input.required<string>();
  /** Said while the card shows examples: "No brew yet – …". */
  public readonly sample = input('');
  public readonly level = model<CardLevel>('standard');

  protected readonly levels = LEVELS;
}

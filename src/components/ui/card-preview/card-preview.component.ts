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
import { ChipGroupComponent } from '../chip-group/chip-group.component';

/** The views the preview can show, smallest first. */
const LEVELS = CARD_LEVELS.map((level) => ({
  value: level,
  label: CARD_GROUP_NAMES[level],
}));

/**
 * The frame of the preview of a list card, only to look at: its title, the
 * view chosen with chips (a named radio group), a note when it shows
 * examples instead of an entry, and the card (the content) on the page
 * gutter, its edge dashed while it shows examples.
 */
@Component({
  selector: 'app-card-preview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, ChipGroupComponent],
  styleUrl: './card-preview.component.scss',
  template: `
    <section [attr.aria-labelledby]="headId()">
      <h2 class="bq-section-title" [id]="headId()">
        {{ 'CARD_PREVIEW_TITLE' | translate }}
      </h2>
      <p class="legend" aria-hidden="true">
        {{ 'CARD_PREVIEW_LEVEL' | translate }}
      </p>
      <app-chip-group
        class="levels"
        [label]="'CARD_PREVIEW_LEVEL' | translate"
        [options]="levels"
        [(value)]="level"
      />
      @if (sample()) {
        <p class="sample">{{ sample() }}</p>
      }
      <div class="card" [class.sample-card]="!!sample()">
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

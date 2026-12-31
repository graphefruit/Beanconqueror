import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';
import { largeText } from '../cell-grid/cell-grid-layout';

let nextId = 0;

/**
 * A group of the values of a detail as a card under its heading
 * ("Rezept", "Mahlen"): a region named by the heading, so a screen reader
 * can jump from group to group.
 */
@Component({
  selector: 'app-detail-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.bq-large]': 'large()' },
  styles: `
    /* The values it holds stand 14 below each other. */
    :host {
      --bq-values-gap: calc(var(--bq-space-3) + var(--bq-space-1) / 2);

      display: block;
      margin-block-start: var(--bq-card-gap);
      padding: var(--bq-section-before) var(--bq-section-pad)
        var(--bq-section-after);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-border-card);
    }

    h3 {
      margin: 0;
      margin-block-end: var(--bq-space-3);
      font-size: var(--bq-type-section);
      font-weight: 700;
      line-height: var(--bq-leading-heading);
      color: var(--bq-text-primary);
      overflow-wrap: anywhere;
    }
  `,
  template: `
    <section [attr.aria-labelledby]="headingId">
      <h3 [id]="headingId">{{ heading() }}</h3>
      <ng-content />
    </section>
  `,
})
export class DetailGroupComponent {
  public readonly heading = input.required<string>();

  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();
  protected readonly large = computed(() => {
    this.windowSize();
    return largeText(window.innerWidth, 16 * this.textScale());
  });

  protected readonly headingId = `detail-group-${nextId++}`;
}

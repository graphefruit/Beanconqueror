import { ChangeDetectionStrategy, Component, input } from '@angular/core';

let nextId = 0;

/**
 * A group of the values of a detail as a card under its heading
 * ("Rezept", "Mahlen"): a region named by the heading, so a screen reader
 * can jump from group to group.
 */
@Component({
  selector: 'app-detail-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* A card: 16 round, 14 by 16 inside, 10 below. */
    :host {
      display: block;
      margin-block-start: calc(var(--bq-space-2) + var(--bq-space-1) / 2);
      padding: calc(var(--bq-space-3) + var(--bq-space-1) / 2) var(--bq-space-4);
      border-radius: var(--bq-radius-card);
      background: var(--bq-surface-card);
      box-shadow:
        var(--bq-shadow-card),
        inset 0 0 0 1px var(--bq-border-card);
    }

    /* 15/700. */
    h3 {
      margin: 0;
      margin-block-end: var(--bq-space-2);
      font-size: var(--bq-type-group);
      font-weight: 700;
      line-height: 1.35;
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

  protected readonly headingId = `detail-group-${nextId++}`;
}

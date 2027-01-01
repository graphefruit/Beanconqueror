import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

import { largeTextOfApp } from '../cell-grid/large-text';

let nextId = 0;

/**
 * A group of the values of a detail as a card under its heading
 * ("Rezept", "Mahlen"): a region named by the heading, so a screen reader
 * can jump from group to group. A sign may stand before the heading. Where it
 * holds `rows`, they go from edge to edge below a line and bring their own
 * padding.
 */
@Component({
  selector: 'app-detail-group',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class.bq-large]': 'large()', '[class.rows]': 'rows()' },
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

    :host(.rows) {
      padding: 0;
      overflow: hidden;

      h3 {
        margin: 0;
        padding: var(--bq-section-before) var(--bq-section-pad)
          var(--bq-space-3);
        border-block-end: 1px solid var(--bq-card-line);
      }
    }

    /* A sheet is no ground for cards: its parts follow each other on it. */
    :host-context(ion-modal.bq-sheet) {
      background: none;
      box-shadow: none;
      border-radius: 0;

      h3 {
        font-size: 1.0625rem;
      }
    }

    h3 {
      display: flex;
      align-items: center;
      gap: calc(var(--bq-space-2) + var(--bq-space-1) / 2);
      margin: 0;
      margin-block-end: var(--bq-space-3);
      font-size: var(--bq-type-section);
      font-weight: 700;
      line-height: var(--bq-leading-heading);
      color: var(--bq-text-primary);
      overflow-wrap: anywhere;
    }

    ion-icon {
      flex: none;
      font-size: 1.375rem;
      color: var(--bq-brass);
    }
  `,
  template: `
    <section [attr.aria-labelledby]="headingId">
      <!-- prettier-ignore -->
      <h3 [id]="headingId">@if (icon() && !large()) {<ion-icon [name]="icon()" aria-hidden="true" />}{{ heading() }}</h3>
      <ng-content />
    </section>
  `,
})
export class DetailGroupComponent {
  public readonly heading = input.required<string>();
  /** The name of a registered sign; none when empty. */
  public readonly icon = input('');
  public readonly rows = input(false, { transform: booleanAttribute });

  protected readonly large = largeTextOfApp();

  protected readonly headingId = `detail-group-${nextId++}`;
}

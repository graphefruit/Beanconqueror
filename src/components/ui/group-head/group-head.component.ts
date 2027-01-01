import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';

/**
 * The head of a group of a list as a row of its own, with how many there are: "In the
 * archive 1". A group of cards or tiles (`strong`) has a larger one and a line from it to
 * the edge, and may have a symbol instead of a count. As a row of a list it stands below a card, whose own gap is part of the 26
 * above it; `--bq-group-above` names another one.
 */
@Component({
  selector: 'app-group-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { '[class.strong]': 'strong()', '[class.dense]': 'dense()' },
  styles: `
    :host {
      display: block;
      padding: calc(
          var(--bq-group-before) - var(--bq-group-above, var(--bq-card-gap))
        )
        var(--bq-gutter) var(--bq-group-after);
    }

    :host(.dense) {
      --bq-group-above: var(--bq-space-2);
    }

    :host(.strong) {
      --bq-group-above: 0px;
    }

    /* The first row of a list stands below the chips of what it shows. */
    :host-context([data-index='0']) {
      --bq-group-above: calc(var(--bq-space-1) * 2.5);
    }

    h2 {
      display: flex;
      align-items: baseline;
      gap: var(--bq-space-2);
      margin: 0;
      font-size: var(--bq-type-state-head);
      font-weight: 650;
      line-height: var(--bq-leading-subhead);
      color: var(--bq-text-primary);
    }

    .label {
      min-width: 0;
      overflow-wrap: anywhere;
    }

    .count {
      font-size: var(--bq-type-caption);
      font-weight: 400;
      color: var(--bq-text-secondary);
      font-variant-numeric: tabular-nums;
    }

    :host(.strong) h2 {
      align-items: center;
      font-size: var(--bq-type-group-head);
      letter-spacing: -0.01em;
      line-height: 1.2;
    }

    :host(.strong) h2::after {
      content: '';
      flex: 1;
      min-width: var(--bq-space-3);
      height: 2px;
      background: var(--bq-border-field);
      opacity: 0.55;
    }

    :host(.strong) .count {
      font-size: var(--bq-type-body);
    }

    ion-icon {
      flex: none;
      width: var(--bq-space-6);
      height: var(--bq-space-6);
      color: var(--bq-brass);
      --beanconqueror-icon-color: var(--bq-brass);
    }
  `,
  template: `
    <h2 [attr.aria-label]="say()" [attr.aria-level]="level()">
      @if (icon(); as name) {
        <ion-icon aria-hidden="true" [name]="name" />
      }
      <span class="label">{{ label() }}</span>&ngsp;
      @if (count() !== undefined) {
        <span class="count">{{ count() }}</span>
      }
    </h2>
  `,
})
export class GroupHeadComponent {
  public readonly label = input.required<string>();
  public readonly count = input<number>();
  /** The name with a count: "In the archive, 1 method". */
  public readonly say = input<string>();
  /** A registered symbol before the label. */
  public readonly icon = input<string>();
  /** 3 for a group within another one. */
  public readonly level = input<3>();
  /** Over a group of cards or tiles instead of the entries in one state. */
  public readonly strong = input(false, { transform: booleanAttribute });
  /** Between the cards of the compact view, which are closer together. */
  public readonly dense = input(false);
}

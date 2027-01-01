import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
} from '@angular/core';

/**
 * The head of a group of a list as a row of its own, with how many there are: "In the
 * archive 1". A group of cards or tiles (`strong`) has a larger one and a line from it to
 * the edge.
 */
@Component({
  selector: 'app-group-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.strong]': 'strong()' },
  styles: `
    :host {
      display: block;
      padding: var(--bq-group-before) var(--bq-gutter) var(--bq-group-after);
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
  `,
  template: `
    <h2 [attr.aria-label]="say()">
      <span class="label">{{ label() }}</span>&ngsp;
      <span class="count">{{ count() }}</span>
    </h2>
  `,
})
export class GroupHeadComponent {
  public readonly label = input.required<string>();
  public readonly count = input.required<number>();
  /** The name: "In the archive, 1 method". */
  public readonly say = input.required<string>();
  /** Over a group of cards or tiles instead of the entries in one state. */
  public readonly strong = input(false, { transform: booleanAttribute });
}

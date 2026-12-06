import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * The head of a group of a list as a row of its own: "In the archive · 1",
 * a heading of level 2 named without the middle dot.
 */
@Component({
  selector: 'app-group-head',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    /* A row of 44 with the heading 16 below its top, 8 above the group. */
    :host {
      display: block;
      box-sizing: border-box;
      min-height: calc(var(--bq-touch-target) + var(--bq-space-2));
      padding: var(--bq-space-4) var(--bq-gutter) var(--bq-space-2);
    }

    h2 {
      margin: 0;
      font-size: var(--bq-type-lead);
      font-weight: 700;
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-primary);
      overflow-wrap: anywhere;
    }

    .count {
      color: var(--bq-text-secondary);
      font-variant-numeric: tabular-nums;
    }
  `,
  template: `
    <h2 [attr.aria-label]="say()">
      {{ label() }} <span class="count">· {{ count() }}</span>
    </h2>
  `,
})
export class GroupHeadComponent {
  public readonly label = input.required<string>();
  public readonly count = input.required<number>();
  /** The name: "In the archive, 1 method". */
  public readonly say = input.required<string>();
}

import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** An aroma as the list shows it; one of the wheel with its colour. */
export interface ListedFlavor {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
}

/**
 * Aromas as running text: an aroma of the wheel has a dot in its colour
 * before its name, which stands in for the "·" between the names; an own
 * aroma has none. The dot is part of the name, so it never wraps alone,
 * and it is drawn only: a screen reader hears the names and the "·". Its
 * thin ring in the tone of the text keeps light colours visible.
 */
@Component({
  selector: 'app-flavor-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styles: `
    :host {
      display: block;
      color: var(--bq-text-primary);
      font-size: var(--bq-type-body);
      line-height: var(--bq-leading-body);
      overflow-wrap: break-word;
    }

    .dotted {
      padding-inline-start: 0.6em;
      background: radial-gradient(
          circle at 0.22em 55%,
          var(--fc) 0 0.17em,
          color-mix(in srgb, var(--bq-text-primary) 62%, transparent) 0.17em
            0.23em,
          transparent 0.24em
        )
        no-repeat 0 0 / 0.5em 100%;
    }

    /* The dot stands in for "·": as far from the name before as "· " is. */
    .dotted.after {
      margin-inline-start: 0.35em;
    }

    .visually-hidden {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  template: `
    <!-- prettier-ignore -->
    @for (item of items(); track item.key; let first = $first) {@if (!first) {@if (item.color) {<span class="visually-hidden"> · </span>} @else {&#32;·&#32;}}<span [class.dotted]="!!item.color" [class.after]="!first" [style.--fc]="item.color ?? null">{{ item.label }}</span>}
  `,
})
export class FlavorListComponent {
  public readonly items = input.required<readonly ListedFlavor[]>();
}

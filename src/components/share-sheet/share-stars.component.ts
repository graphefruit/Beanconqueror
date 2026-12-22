import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

type Star = 'full' | 'half' | 'empty';

/**
 * Five stars of a rating in a shared picture, drawn inline: an ion-icon
 * would not come out in the picture. Full ones filled, empty ones outlined,
 * a half one outlined with its first half filled. The picture names the
 * rating in its description.
 */
@Component({
  selector: 'app-share-stars',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true' },
  styles: `
    :host {
      display: inline-flex;
      gap: 0.4cqw;
    }

    span {
      position: relative;
      display: inline-flex;
    }

    svg {
      width: 1em;
      height: 1em;
    }

    path {
      fill: none;
      stroke: currentColor;
      stroke-linejoin: round;
      stroke-width: 32px;
    }

    .full path {
      fill: currentColor;
    }

    .half {
      position: absolute;
      inset: 0;
      clip-path: inset(0 50% 0 0);
    }
  `,
  template: `
    @for (star of shown(); track $index) {
      <span [attr.data-star]="star">
        <svg viewBox="0 0 512 512" [class.full]="star === 'full'">
          <path [attr.d]="shape" />
        </svg>
        @if (star === 'half') {
          <svg viewBox="0 0 512 512" class="full half">
            <path [attr.d]="shape" />
          </svg>
        }
      </span>
    }
  `,
})
export class ShareStarsComponent {
  /** Of 5, in whole or half stars. */
  public readonly stars = input.required<number>();

  // The outline of Ionic's star, so full and empty ones have the same size.
  protected readonly shape =
    'M480 208H308L256 48l-52 160H32l140 96-54 160 138-100 138 100-54-160Z';
  protected readonly shown = computed<Star[]>(() =>
    [1, 2, 3, 4, 5].map((step) =>
      step <= this.stars()
        ? 'full'
        : step - 0.5 === this.stars()
          ? 'half'
          : 'empty',
    ),
  );
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { starFill, STARS } from '../../../components/ui/star-rating/star-rules';

/**
 * A rating on the scale 5 to read, not to give: five small stars in a line, in brass as far as
 * it goes, a part of one as half of it. The number stands beside them, so a screen reader hears
 * nothing of them. One element, as a list can have hundreds of them.
 */
@Component({
  selector: 'app-star-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[style.--given]': 'given()' },
  template: '',
  styles: `
    /* They grow with the text. */
    :host {
      --star: 0.875rem;
      display: block;
      flex: none;
      width: calc(5 * var(--star));
      height: var(--star);
      background: linear-gradient(
        to right,
        var(--bq-brass) var(--given),
        var(--bq-rating-empty) 0
      );
      forced-color-adjust: none;
      mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'%3E%3Cpath d='M394 480a16 16 0 01-9.39-3L256 383.76 127.39 477a16 16 0 01-24.55-18.08L153 310.35 23 221.2a16 16 0 019-29.2h160.38l48.4-148.95a16 16 0 0130.44 0l48.4 149H480a16 16 0 019.05 29.2L359 310.35l50.13 148.53A16 16 0 01394 480z'/%3E%3C/svg%3E")
        0 / var(--star) repeat-x;
    }

    :host:dir(rtl) {
      transform: scaleX(-1);
    }
  `,
})
export class StarLineComponent {
  public readonly rating = input.required<number>();

  protected readonly given = computed(() => {
    const stars = STARS.reduce(
      (sum, star) => sum + starFill(star, this.rating()),
      0,
    );
    return `${(stars / STARS.length) * 100}%`;
  });
}

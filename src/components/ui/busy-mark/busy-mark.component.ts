import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonIcon } from '@ionic/angular';

/**
 * The sign of something that runs: the bean, which turns, in a text, in a row or on its own;
 * or the logo, its beans still on the ground of the pictures as the head of a card, and `large`,
 * swaying, on a page that has found nothing yet. It is only seen: a word beside it says what
 * is waited for. It moves as long as it is shown, and stands still where less motion is
 * asked for.
 */
@Component({
  selector: 'app-busy-mark',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  host: { 'aria-hidden': 'true', '[class]': '[look(), size()]' },
  template: `
    @if (look() === 'logo') {
      <img
        [src]="
          size() === 'large'
            ? 'assets/img/brand-mark.svg'
            : 'assets/img/brand-mark.svg#beans'
        "
        alt=""
      />
    } @else {
      <ion-icon name="beanconqueror-nodo-coffee-bean" />
    }
  `,
  styles: `
    :host {
      display: inline-grid;
      flex: none;
      place-items: center;
      inline-size: var(--side);
      block-size: var(--side);
    }

    /* A sign grows with the text beside it. */
    :host(.bean) {
      --side: 1.375rem;
      color: var(--bq-brass);
    }

    :host(.bean.text) {
      --side: 1.125rem;
      vertical-align: text-bottom;
    }

    :host(.bean.large) {
      --side: 2.5rem;
    }

    ion-icon {
      inline-size: 100%;
      block-size: 100%;
      color: inherit;
      animation: turn var(--motion-turn) linear infinite;
    }

    :host(.logo) {
      --side: var(--bq-space-12);
      border-radius: var(--bq-radius-tile);
      background: var(--bq-tile);
    }

    img {
      inline-size: 76%;
    }

    /* The mark is a disc of its own. */
    :host(.logo.large) {
      --side: calc(var(--bq-space-1) * 21);
      background: none;
    }

    :host(.large) img {
      inline-size: 100%;
      transform-origin: 50% 92%;
      animation: sway var(--motion-sway) ease-in-out infinite;
    }

    @keyframes turn {
      to {
        transform: rotate(1turn);
      }
    }

    @keyframes sway {
      0%,
      100% {
        transform: rotate(-5deg);
      }
      50% {
        transform: rotate(5deg);
      }
    }
  `,
})
export class BusyMarkComponent {
  public readonly look = input<'bean' | 'logo'>('bean');
  public readonly size = input<'text' | 'row' | 'large'>('row');
}

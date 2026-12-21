import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';

import { appTextScale } from '../../classes/angular/text-scale';
import { LongPressDirective } from '../../directive/long-press.directive';

/** From this text size on the count moves over the corner of the symbol. */
const LARGE_TEXT_SCALE = 1.3;

@Component({
  selector: 'app-header-button',
  imports: [IonButton, IonIcon, LongPressDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.large-text]': 'largeText()' },
  template: `
    @if (longPressEnabled()) {
      <ion-button
        tappable
        [class]="buttonClass()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-haspopup]="hasPopup() || null"
        fill="clear"
        (click)="clicked.emit($event)"
        (long-press)="longPressed.emit($event)"
      >
        <ion-icon
          aria-hidden="true"
          class="ion-color-accent"
          [name]="icon()"
          slot="icon-only"
        />
      </ion-button>
    } @else {
      <ion-button
        tappable
        [class]="buttonClass()"
        [attr.aria-label]="ariaLabel() || null"
        [attr.aria-haspopup]="hasPopup() || null"
        fill="clear"
        (click)="clicked.emit($event)"
      >
        <ion-icon
          aria-hidden="true"
          class="ion-color-accent"
          [name]="icon()"
          slot="icon-only"
        />
      </ion-button>
    }
    @if (count() > 0) {
      <span class="badge" aria-hidden="true">{{ count() }}</span>
    }
  `,
  styles: `
    /* As high as its button, so the count sits on the button's corner and
       not above it where the bar is taller (largest text). */
    :host {
      position: relative;
      display: inline-flex;
    }

    /* A count at the top end of the symbol, e.g. the filters set; the name
       of the button says it, and a tap on it still reaches the button. */
    .badge {
      position: absolute;
      inset-block-start: 0;
      inset-inline-end: 0;
      min-width: calc(var(--bq-space-4) + var(--bq-space-1));
      padding-inline: var(--bq-space-1);
      border-radius: var(--bq-radius-pill);
      background: var(--bq-text-primary);
      color: var(--bq-surface-page);
      /* Capped: at the largest text it would cover half the symbol. */
      font-size: min(var(--bq-type-micro), 13px);
      font-weight: 600;
      line-height: var(--bq-leading-caption);
      text-align: center;
      font-variant-numeric: tabular-nums;
      pointer-events: none;
    }

    /* From large text on the count sits over the corner, so the symbol
       stays free. */
    :host(.large-text) .badge {
      inset-block-start: calc(-1 * var(--bq-space-2, 8px));
      inset-inline-end: calc(-1 * var(--bq-space-2, 8px));
      font-size: min(var(--bq-type-micro, 0.75rem), 15.6px);
    }
  `,
})
export class HeaderButtonComponent {
  public readonly icon = input.required<string>();
  public readonly ariaLabel = input<string>();
  /** What the button opens, e.g. 'dialog' for a sheet. */
  public readonly hasPopup = input<'dialog' | 'menu'>();
  public readonly buttonClass = input('big-add-icon');
  public readonly longPressEnabled = input(false);
  /** Shown on the symbol when above 0, e.g. the filters set. */
  public readonly count = input(0);
  public readonly clicked = output<Event>();
  public readonly longPressed = output<Event>();

  private readonly textScale = appTextScale();
  protected readonly largeText = computed(
    () => this.count() > 0 && this.textScale() >= LARGE_TEXT_SCALE,
  );
}

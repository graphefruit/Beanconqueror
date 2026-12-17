import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  linkedSignal,
  output,
  untracked,
  viewChild,
} from '@angular/core';

import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { refitOnResize } from '../../../classes/angular/refit-on-resize';
import { appTextScale } from '../../../classes/angular/text-scale';
import { windowSizes } from '../../../classes/angular/window-size';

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
 * thin ring in the tone of the text keeps light colours visible. With
 * `lines` the list ends after that many lines in "and 12 more", measured at
 * the width and text size it has; with `all` a button reads all of them.
 */
@Component({
  selector: 'app-flavor-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonIcon],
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

    .text {
      margin: 0;
    }

    .more {
      margin-inline-start: 0.3em;
      color: var(--bq-text-secondary);
    }

    .all {
      display: flex;
      align-items: center;
      justify-content: space-between;
      width: 100%;
      min-height: var(--bq-touch-target);
      padding: 0;
      border: 0;
      background: none;
      color: var(--bq-text-primary);
      font: inherit;
      font-weight: 600;
      text-align: start;
      cursor: pointer;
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
    <p #text class="text">
      <!-- prettier-ignore -->
      @for (item of shownItems(); track item.key; let first = $first) {@if (!first) {@if (item.color) {<wbr /><span class="visually-hidden"> · </span>} @else {&#32;·&#32;}}<span [class.dotted]="!!item.color" [class.after]="!first" [style.--fc]="item.color ?? null">{{ item.label }}</span>}
      @if (hidden() > 0) {
        &#32;<span class="more">{{
          'CUPPING.MORE_AROMAS' | translate: { count: hidden() }
        }}</span>
      }
    </p>
    @if (all() && hidden() > 0) {
      <button type="button" class="all" (click)="allOpened.emit()">
        {{ 'CUPPING.ALL_AROMAS' | translate: { count: items().length } }}
        <ion-icon name="chevron-forward-outline" aria-hidden="true" />
      </button>
    }
  `,
})
export class FlavorListComponent {
  public readonly items = input.required<readonly ListedFlavor[]>();
  /** At most this many lines; all of them without. */
  public readonly lines = input<number | null>(null);
  /** A button "All 14 aromas" below a list that is cut. */
  public readonly all = input(false);
  /** The button "All … aromas" was tapped. */
  public readonly allOpened = output();

  private readonly text = viewChild.required<ElementRef<HTMLElement>>('text');
  private readonly textScale = appTextScale();
  private readonly windowSize = windowSizes();

  /** How many are shown; measured anew when the list, text or window change. */
  private readonly count = linkedSignal(() => {
    this.textScale();
    this.windowSize();
    this.lines();
    return this.items().length;
  });
  protected readonly shownItems = computed(() =>
    this.items().slice(0, this.count()),
  );
  protected readonly hidden = computed(
    () => this.items().length - this.count(),
  );

  public constructor() {
    addIcons({ chevronForwardOutline });
    // A new width (a page that opens, a turned tablet): all again, then cut.
    refitOnResize(this.text, () => {
      const all = this.items().length;
      if (this.count() === all) {
        this.measure();
      } else {
        this.count.set(all);
      }
    });
    // With every aroma drawn, the first that ends below the last line
    // decides how many fit, one less for "and 12 more"; if the text is
    // still too high after that, one less again.
    afterRenderEffect(() => {
      this.count();
      this.lines();
      untracked(() => this.measure());
    });
  }

  private measure(): void {
    const count = this.count();
    const lines = this.lines();
    if (lines === null || count === 0) {
      return;
    }
    const text = this.text().nativeElement;
    // Not laid out yet (a sheet still opening): measured once it has a width.
    if (text.getBoundingClientRect().width === 0) {
      return;
    }
    const style = getComputedStyle(text);
    // "normal" has no number: about 1.2 times the font size.
    const line =
      parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
    const top = text.getBoundingClientRect().top;
    const limit = top + lines * line + 1;
    if (text.getBoundingClientRect().bottom <= limit) {
      return;
    }
    // Cutting saves nothing when the whole list is one line more at most.
    if (
      count === this.items().length &&
      text.getBoundingClientRect().bottom <= limit + line
    ) {
      return;
    }
    if (count < this.items().length) {
      this.count.set(count - 1);
      return;
    }
    const names = [
      ...text.querySelectorAll(
        ':scope > span:not(.more):not(.visually-hidden)',
      ),
    ];
    const over = names.findIndex(
      (name) => name.getBoundingClientRect().bottom > limit,
    );
    this.count.set(Math.max(0, (over < 0 ? count : over) - 1));
  }
}

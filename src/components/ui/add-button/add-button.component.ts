import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  input,
  output,
  signal,
} from '@angular/core';

import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add } from 'ionicons/icons';

/** The way to add on a list page: the button of its empty list, else the "+". */
export const WAY_TO_ADD =
  'app-empty-state ion-button.main, app-add-button:not([inert]) button';

/** Scrolling of less than this is no change of direction. */
const TURN_PX = 8;

/**
 * Whether the "+" of a list is away: it goes while the list scrolls
 * down and comes back as soon as it scrolls up, and at its top. Only a change
 * of direction of more than 8 px counts; the first reading starts at the top.
 */
export class ScrollAway {
  private readonly gone = signal(false);
  public readonly away = this.gone.asReadonly();
  /** Where the current direction started, or turned last. */
  private from = 0;

  public scrolled(top: number): void {
    if (top <= 0) {
      this.from = 0;
      this.gone.set(false);
      return;
    }
    const away = this.gone();
    if (away ? top < this.from - TURN_PX : top > this.from + TURN_PX) {
      this.gone.set(!away);
      this.from = top;
    } else if (away ? top > this.from : top < this.from) {
      this.from = top;
    }
  }

  /** Follows the scrolling of `element`; the function given back stops it. */
  public follow(element: HTMLElement): () => void {
    const listener = () => this.scrolled(element.scrollTop);
    element.addEventListener('scroll', listener, { passive: true });
    return () => element.removeEventListener('scroll', listener);
  }

  /** Follows the scrolling of the list `content` until `destroyRef` ends. */
  public async followContent(
    content: IonContent | undefined,
    destroyRef: DestroyRef,
  ): Promise<void> {
    const scroller = await content?.getScrollElement();
    if (scroller && !destroyRef.destroyed) {
      destroyRef.onDestroy(this.follow(scroller));
    }
  }
}

/**
 * The "+" of a list: floating in the bottom end corner of
 * its page on every platform, 16 from the edges, named for its list ("Add
 * grinder"). `away` while the list scrolls down or the search is used
 * (`typing`): it slides out and leaves the reach of touch, keyboard and
 * screen readers. Messages stand above it (UIToast).
 */
@Component({
  selector: 'app-add-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IonIcon],
  styleUrl: './add-button.component.scss',
  host: {
    '[class.away]': 'away() || typing()',
    '[class.absent]': 'absent()',
    '[attr.inert]': "away() || typing() || absent() ? '' : null",
  },
  template: `
    <button
      type="button"
      class="add"
      [attr.aria-label]="label()"
      (click)="pressed.emit()"
    >
      <ion-icon name="add" aria-hidden="true" />
    </button>
  `,
})
export class AddButtonComponent {
  /** The name of the button, e.g. "Add grinder". */
  public readonly label = input.required<string>();
  public readonly away = input(false);
  /** Without an entry the button of the empty list (`app-empty-state`) is the one way to add. */
  public readonly absent = input(false);
  /** The search is used (ListHeadComponent.typing): "+" makes room. */
  public readonly typing = input(false);
  public readonly pressed = output<void>();

  public constructor() {
    addIcons({ add });
  }
}

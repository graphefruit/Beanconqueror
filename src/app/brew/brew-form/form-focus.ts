import {
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  Injector,
} from '@angular/core';

import { focusAfterRender } from '../../../services/a11y/focus-when-shown';

/** What can be tapped to open something; a button of Ionic hides the native one. */
const KEYS = 'ion-button, button, a, [tabindex]';

/**
 * Where the focus goes in the form of a brew once something is gone that lay over it, a sheet or
 * its live view: back to the key that was tapped for that.
 */
@Injectable()
export class FormFocus {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  /** WebKit gives a key that is tapped no focus, so nobody else knows where to lead back to. */
  private lastKey: HTMLElement | null = null;

  constructor() {
    const note = ({ target }: MouseEvent) => {
      this.lastKey = (target as HTMLElement).closest<HTMLElement>(KEYS);
    };
    this.page.addEventListener('click', note, { capture: true });
    this.destroyRef.onDestroy(() =>
      this.page.removeEventListener('click', note, { capture: true }),
    );
  }

  /** The key tapped last, for whoever has just been opened by it. */
  public opener(): HTMLElement | null {
    return this.lastKey;
  }

  /** Whether it is in such a part of the page, and not in a sheet above that. */
  public isIn(selector: string): boolean {
    const { activeElement } = document;
    return (
      this.page.contains(activeElement) &&
      activeElement.closest(selector) !== null
    );
  }

  /** The heading of the form, or that of the live view while it lies over that. */
  public title(): HTMLElement | null {
    return this.find('h1');
  }

  /** The first of this kind that nothing covers. */
  public find(selector: string): HTMLElement | null {
    return (
      [...this.page.querySelectorAll<HTMLElement>(selector)].find((element) =>
        this.isInReach(element),
      ) ?? null
    );
  }

  /** Once the page has been drawn without what was opened by `opener`, which can be gone, too. */
  public backTo(opener: HTMLElement | null): void {
    this.leadTo(() => (this.isInReach(opener) ? opener : this.title()));
  }

  /** Finds the element as soon as the page is drawn anew. A sheet can close after its page. */
  public leadTo(target: () => HTMLElement | null): void {
    if (!this.destroyRef.destroyed) {
      focusAfterRender(this.injector, target);
    }
  }

  /** Whether an element of the page can take the focus. */
  public isInReach(element: HTMLElement | null): element is HTMLElement {
    return (
      this.page.contains(element) &&
      !this.page.contains(element.closest('[inert]')) &&
      element.getClientRects().length > 0
    );
  }
}

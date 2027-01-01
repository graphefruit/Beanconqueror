import {
  afterRenderEffect,
  Directive,
  ElementRef,
  inject,
  input,
} from '@angular/core';

/**
 * A key that takes no tap while it works but keeps the focus, so it is not
 * `disabled`: a screen reader says that it is unavailable. Ionic takes
 * `aria-disabled` over only once, when it draws the button inside; so it is set
 * on that button itself.
 */
@Directive({ selector: 'ion-button[appHeldKey]' })
export class HeldKeyDirective {
  public readonly appHeldKey = input.required<boolean>();

  public constructor() {
    const root =
      inject<ElementRef<HTMLElement>>(ElementRef).nativeElement.shadowRoot;
    afterRenderEffect((onCleanup) => {
      const isHeld = this.appHeldKey();
      const tell = () => {
        const key = root?.querySelector('button');
        if (isHeld) {
          key?.setAttribute('aria-disabled', 'true');
        } else {
          key?.removeAttribute('aria-disabled');
        }
        return !!key;
      };
      if (!root || tell()) {
        return;
      }
      // Ionic has not drawn the button yet.
      const drawn = new MutationObserver(() => {
        if (tell()) {
          drawn.disconnect();
        }
      });
      drawn.observe(root, { childList: true, subtree: true });
      onCleanup(() => drawn.disconnect());
    });
  }
}

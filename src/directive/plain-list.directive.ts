import { Directive, ElementRef, inject } from '@angular/core';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/**
 * An ion-list that only draws the card round its rows, e.g. the radios of a
 * group: Ionic makes every ion-list a list, and a list may not hold radios.
 */
@Directive({ selector: 'ion-list[plainList]' })
export class PlainListDirective {
  constructor() {
    const host = inject<ElementRef<StencilElement>>(ElementRef).nativeElement;
    // ion-list sets role="list" when it renders; the role is set after that.
    const loaded = host.componentOnReady?.() ?? Promise.resolve();
    void loaded.then(() => host.setAttribute('role', 'none'));
  }
}

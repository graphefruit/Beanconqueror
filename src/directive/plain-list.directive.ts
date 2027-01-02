import { Directive, ElementRef, inject } from '@angular/core';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/**
 * An ion-list that only draws the card round its rows, e.g. the radios of a
 * group: Ionic makes every ion-list a list, and a list may not hold radios.
 *
 * Likewise the header and the content of a column beside a list (`noLandmark`): Ionic
 * makes them the banner and the main part, of which a page has one.
 */
@Directive({
  selector:
    'ion-list[plainList], ion-header[noLandmark], ion-content[noLandmark]',
})
export class PlainListDirective {
  constructor() {
    const host = inject<ElementRef<StencilElement>>(ElementRef).nativeElement;
    // Ionic sets its role when it renders; this one is set after that.
    const loaded = host.componentOnReady?.() ?? Promise.resolve();
    void loaded.then(() => host.setAttribute('role', 'none'));
  }
}

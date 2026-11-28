import {
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  signal,
} from '@angular/core';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/**
 * Says on the button of an ion-item whether the part it opens is open. Ionic
 * passes only aria-label from the item to its button, so `aria-expanded` on
 * the item would not reach TalkBack and VoiceOver.
 */
@Directive({ selector: 'ion-item[itemExpanded]' })
export class ItemExpandedDirective {
  public readonly itemExpanded = input.required<boolean>();

  constructor() {
    const host = inject<ElementRef<StencilElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const rendered = signal(false);
    // The directive can run before Ionic has defined and rendered the element.
    void customElements
      .whenDefined(host.localName)
      .then(() => host.componentOnReady?.())
      .then(() => {
        if (!destroyRef.destroyed) {
          rendered.set(true);
        }
      });
    effect(() => {
      const expanded = String(this.itemExpanded());
      if (rendered()) {
        host.shadowRoot
          ?.querySelector('button')
          ?.setAttribute('aria-expanded', expanded);
      }
    });
  }
}

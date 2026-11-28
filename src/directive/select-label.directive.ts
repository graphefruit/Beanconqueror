import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  NgZone,
} from '@angular/core';

type StencilElement = HTMLElement & {
  componentOnReady?: () => Promise<unknown>;
};

/**
 * Keeps the visible label of an ion-select out of the screen reader's swipe
 * order. Ionic names the select's button "label, value" already, so TalkBack
 * and VoiceOver otherwise stop on the label text and then on the button that
 * says it again. The label stays visible and still opens the select on a tap.
 */
@Directive({ selector: 'ion-select' })
export class SelectLabelDirective {
  constructor() {
    const host = inject<ElementRef<StencilElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    const zone = inject(NgZone);
    let observer: MutationObserver | undefined;
    // The directive can run before Ionic has defined and rendered the element.
    const loaded = customElements
      .whenDefined(host.localName)
      .then(() => host.componentOnReady?.());
    void loaded.then(() => {
      const root = host.shadowRoot;
      if (!root || destroyRef.destroyed) {
        return;
      }
      hideLabel(root);
      // Without zone.js the select can be ready before its label is rendered,
      // so the label is hidden whenever Ionic renders it.
      zone.runOutsideAngular(() => {
        observer = new MutationObserver(() => hideLabel(root));
        observer.observe(root, { subtree: true, childList: true });
      });
    });
    destroyRef.onDestroy(() => observer?.disconnect());
  }
}

function hideLabel(root: ShadowRoot): void {
  const label = root.querySelector('.label-text-wrapper');
  if (label && label.getAttribute('aria-hidden') !== 'true') {
    label.setAttribute('aria-hidden', 'true');
  }
}

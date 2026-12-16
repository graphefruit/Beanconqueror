import { DestroyRef, Directive, ElementRef, inject } from '@angular/core';

import { HEADING_OFFSET } from '../settings/group/section-title.component';

/**
 * Headings without a heading tag: older sections and Ionic's card titles,
 * which are level 2. Section titles with a tag follow HEADING_OFFSET.
 */
const ROLE_HEADINGS =
  '[role="heading"]:not(h1, h2, h3, h4, h5, h6), ion-card-title';

/** Where the level the content gave a heading is kept. */
const LEVEL_ATTRIBUTE = 'data-bq-own-level';

/** Puts every heading without a heading tag below `root` one level lower than its content made it. */
export function lowerHeadings(root: ParentNode): void {
  for (const heading of root.querySelectorAll(ROLE_HEADINGS)) {
    const level = Number(
      heading.getAttribute(LEVEL_ATTRIBUTE) ??
        heading.getAttribute('aria-level') ??
        2,
    );
    heading.setAttribute(LEVEL_ATTRIBUTE, String(level));
    const lowered = String(level + 1);
    if (heading.getAttribute('aria-level') !== lowered) {
      heading.setAttribute('aria-level', lowered);
    }
  }
}

/**
 * Content that is a page of its own on a phone (title h1, sections h2) sits
 * below the pane title (h2) beside the hub on a wide tablet; its headings go
 * one level down there. Section titles read HEADING_OFFSET; headings without
 * a tag get their aria-level lowered, also when they come later or Ionic sets
 * the level of a card title again as it renders.
 */
@Directive({
  selector: '[appSubordinateHeadings]',
  providers: [{ provide: HEADING_OFFSET, useValue: 1 }],
})
export class SubordinateHeadingsDirective {
  public constructor() {
    const root = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const observer = new MutationObserver(() => lowerHeadings(root));
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['aria-level', 'role'],
    });
    lowerHeadings(root);
    inject(DestroyRef).onDestroy(() => observer.disconnect());
  }
}

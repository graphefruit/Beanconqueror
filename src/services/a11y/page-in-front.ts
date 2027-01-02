import { DOCUMENT, ElementRef, inject } from '@angular/core';
import { toObservable } from '@angular/core/rxjs-interop';

import {
  combineLatest,
  distinctUntilChanged,
  filter,
  fromEvent,
  map,
  merge,
  Observable,
  startWith,
} from 'rxjs';

import { OverlayStackA11yService } from './overlay-stack-a11y.service';

/**
 * The events of Ionic for the page around the component. They do not bubble, so they are
 * caught on their way down; Ionic also tells a page that leaves together with the tabs
 * around it. Call in an injection context.
 */
function pageEvents(): (type: string) => Observable<Event> {
  const document = inject(DOCUMENT);
  const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  return (type) =>
    fromEvent(document, type, { capture: true }).pipe(
      filter(({ target }) => target === host.closest('ion-router-outlet > *')),
    );
}

/** The page around the component is about to be shown again. Call in an injection context. */
export function pageReturns(): Observable<Event> {
  return pageEvents()('ionViewWillEnter');
}

/**
 * Whether the page around the component can be seen: it is in front in its
 * tab, the tab is the one shown, no dialog lies over it, and the phone is not
 * locked and shows no other app. Ionic keeps a page that is not, so what still
 * runs there has to stop by itself. Tells how it stands, then every change.
 * For a component of a page, not of a dialog; call in an injection context.
 *
 * An observable, as a signal would tell too late: Ionic takes a page that
 * leaves out of change detection, and no effect of it runs until it is back.
 */
export function pageInFront(): Observable<boolean> {
  const document = inject(DOCUMENT);
  const told = pageEvents();
  // No "did" comes when the user lets go of a swipe back.
  const entered = merge(
    told('ionViewDidEnter').pipe(map(() => true)),
    told('ionViewDidLeave').pipe(map(() => false)),
  ).pipe(startWith(true));
  const covered = toObservable(inject(OverlayStackA11yService).pageCovered);
  const appShown = fromEvent(document, 'visibilitychange').pipe(
    startWith(undefined),
    map(() => !document.hidden),
  );
  return combineLatest([entered, covered, appShown]).pipe(
    map(
      ([isEntered, isCovered, isShown]) => isEntered && !isCovered && isShown,
    ),
    distinctUntilChanged(),
  );
}

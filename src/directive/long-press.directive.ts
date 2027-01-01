import {
  DestroyRef,
  Directive,
  ElementRef,
  EventEmitter,
  inject,
  OnInit,
  Output,
} from '@angular/core';

import { Subscription, timer } from 'rxjs';

import { LongPressTime } from '../services/long-press-time';

/** A mobile browser sends the click of a lifted finger within 300 ms. */
const CLICK_AFTER_RELEASE_MS = 400;
/** The click of a lifted finger comes without them; a new touch starts so. */
const NEW_TOUCH = ['pointerdown', 'touchstart'];

/**
 * A long press of the time of the platform, or the context menu key
 * or Shift+F10 on a keyboard, which ask for the same menu. A button on the host with
 * `data-own-press` is pressed for itself, however long.
 */
@Directive({
  selector: '[long-press]',
  host: { '(keydown)': 'keyDown($event)' },
})
export class LongPressDirective implements OnInit {
  private elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly time = inject(LongPressTime).ms;

  private timerSub: Subscription;

  @Output('long-press') public longPress = new EventEmitter<any>();

  /**
   * Lifting the finger after a long press still ends in a click where the
   * finger is: on the host (its short tap action), or on the backdrop or an
   * entry of the sheet the long press just opened, which Ionic keeps
   * clickable whatever the page does. However long the finger stays down,
   * that one click is swallowed before anything sees it. A new touch has a
   * click of its own and gets through, as do keyboard and screen reader
   * activation, which are a click only.
   */
  private guardTimer: ReturnType<typeof setTimeout> | undefined;
  private guarding = false;
  private readonly swallowClick = (ev: Event) => {
    ev.stopImmediatePropagation();
    ev.preventDefault();
    this.endGuard();
  };

  constructor() {
    // A sheet may outlive the host; the guard ends shortly after it.
    inject(DestroyRef).onDestroy(() => this.released());
  }

  public ngOnInit() {
    const isTouch = 'ontouchstart' in document.documentElement;
    const element = this.elementRef.nativeElement;
    element.addEventListener(
      'touchstart',
      (ev) => {
        if ((ev.target as Element).closest?.('[data-own-press]')) {
          return;
        }
        this.timerSub = timer(this.time()).subscribe(() =>
          this.emitLongPress(ev),
        );
      },
      { passive: true },
    );

    element.addEventListener('touchmove', () => this.unsub(), {
      passive: true,
    });
    for (const type of ['touchend', 'touchcancel']) {
      element.addEventListener(type, () => this.end(), { passive: true });
    }

    element.onpointerup = () => this.end();
    element.onpointercancel = () => this.end();
    if (isTouch) {
      element.onpointerleave = () => {
        this.unsub();
      };
    }
  }

  protected keyDown(event: KeyboardEvent): void {
    if (
      event.key === 'ContextMenu' ||
      (event.shiftKey && event.key === 'F10')
    ) {
      event.preventDefault();
      if (!event.repeat) {
        this.longPress.emit(event);
      }
    }
  }

  private emitLongPress(ev: Event) {
    if (!this.guarding) {
      this.guarding = true;
      // Capture on the window: before the backdrop and every other listener.
      window.addEventListener('click', this.swallowClick, true);
      for (const type of NEW_TOUCH) {
        window.addEventListener(type, this.endGuard, true);
      }
    }
    this.longPress.emit(ev);
  }

  private end() {
    this.unsub();
    this.released();
  }

  /** The finger is up: its click comes now or not at all. */
  private released() {
    if (this.guarding) {
      clearTimeout(this.guardTimer);
      this.guardTimer = setTimeout(
        () => this.endGuard(),
        CLICK_AFTER_RELEASE_MS,
      );
    }
  }

  private readonly endGuard = () => {
    clearTimeout(this.guardTimer);
    window.removeEventListener('click', this.swallowClick, true);
    for (const type of NEW_TOUCH) {
      window.removeEventListener(type, this.endGuard, true);
    }
    this.guarding = false;
  };

  private unsub() {
    if (this.timerSub && !this.timerSub.closed) {
      this.timerSub.unsubscribe();
    }
  }
}

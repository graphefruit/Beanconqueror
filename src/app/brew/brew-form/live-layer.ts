import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  signal,
  untracked,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import type { BrewEvent } from '../../../brew-session/brew-session';
import { afterFrame } from '../../../classes/angular/after-frame';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { FormFocus } from './form-focus';

/** What lies below the live view, and that view itself. */
const FORM = 'ion-header, ion-content';
const LIVE_VIEW = 'app-live-view';

/**
 * The live view over the form: whether it is open, what lies below it then, and where the focus
 * goes as it comes and goes. Somebody opens it before the brew or in it, and the start does so
 * where the settings ask for that. It closes with the end of the brew, whoever has ended it.
 */
@Injectable()
export class LiveLayer {
  private readonly session = inject(BREW_SESSION);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly focus = inject(FormFocus);

  /** Somebody has opened it, or the brew that runs has. */
  private readonly stays = signal(false);
  /** Until the brew begins it is there with its start alone, and goes if that is taken back. */
  private readonly comesWithStart = computed(() => {
    const { phase } = this.session.state();
    return (phase === 'starting' || phase === 'waiting') && this.opensItself();
  });

  public readonly isOpen = computed(
    () => this.stays() || this.comesWithStart(),
  );
  /**
   * Nobody sees the form below it, so nothing is drawn there: what is measured comes into it as
   * the live view closes.
   */
  public readonly covers = this.isOpen;
  /**
   * And nobody gets there. To take a whole form out of reach is work for the very frame that a
   * brew begins with, so that waits until the live view has come.
   */
  public readonly shutsOff = computed(() => this.isOpen() && this.hasCome());
  /** Closed it is kept ready for a start. In a brew that is followed in the form it rests. */
  public readonly rests = computed(
    () => !this.isOpen() && this.session.state().phase !== 'before',
  );

  private readonly hasCome = signal(false);
  private leadsTo: (() => HTMLElement | null) | undefined;

  /** Not somebody but a device has ended the brew. If that goes on, so does the live view. */
  private isToReturn = false;
  /** The key that somebody has opened it with. */
  private opener: HTMLElement | null = null;
  /** What somebody has asked for, that it opens or closes, until it does. */
  private asked: boolean | undefined;

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.session.events$
      .pipe(takeUntilDestroyed())
      .subscribe((event) => this.follow(event));
    // Runs before the page is drawn, so that what goes out of reach still has the focus.
    effect(() => {
      const isOpen = this.isOpen();
      untracked(() => this.leadFocus(isOpen));
      this.hasCome.set(false);
      if (isOpen) {
        afterFrame(() => this.hasCome.set(true), destroyRef);
      }
    });
  }

  public open(): void {
    this.opener = this.focus.opener();
    this.asked = true;
    this.stays.set(true);
  }

  /**
   * "‹", back and Escape. A brew that runs goes on, but nothing waits or begins unseen: a start
   * that is still under way is taken back. The focus goes back to where somebody came from, or
   * to what `to` finds.
   */
  public close(to?: () => HTMLElement | null): void {
    this.leadsTo = to;
    this.asked = false;
    this.stays.set(false);
    if (this.session.offers().has('stopWaiting')) {
      this.session.press('stopWaiting');
    }
  }

  private follow(event: BrewEvent): void {
    switch (event.kind) {
      case 'started':
        if (this.opensItself()) {
          this.stays.set(true);
        }
        return;
      case 'resumed':
        if (this.isToReturn) {
          this.stays.set(true);
        }
        return;
      case 'stopped':
        this.isToReturn = this.stays() && event.shot.stoppedBy !== 'button';
        this.stays.set(false);
        return;
      case 'reset':
        // Without a shot it is a wait that begins or ends, and the live view stays for the next.
        if (event.shot) {
          this.isToReturn = false;
          this.stays.set(false);
        }
    }
  }

  private opensItself(): boolean {
    return this.settings().bluetooth_scale_maximize_on_start_timer;
  }

  /**
   * To "‹", and back to where somebody came from. A brew that opens or closes it leaves the focus
   * alone, unless that would go with what is covered or gone.
   */
  private leadFocus(isOpen: boolean): void {
    const isAsked = this.asked === isOpen;
    this.asked = undefined;
    if (isOpen && !isAsked) {
      this.opener = null;
    }
    if (isAsked) {
      this.focus.leadTo(() => (isOpen ? this.wayBack() : this.origin()));
    } else if (this.focus.isIn(isOpen ? FORM : LIVE_VIEW)) {
      this.focus.leadTo(() =>
        isOpen ? this.focus.find('app-form-foot .main') : this.focus.title(),
      );
    }
  }

  private wayBack(): HTMLElement | null {
    return this.focus.find(`${LIVE_VIEW} app-header-button ion-button`);
  }

  /** In a shot the line below the title leads there again, before it the card of the devices. */
  private origin(): HTMLElement | null {
    const to = this.leadsTo?.();
    this.leadsTo = undefined;
    if (to) {
      return to;
    }
    return this.focus.isInReach(this.opener)
      ? this.opener
      : (this.focus.find('app-form-line .live button') ?? this.focus.title());
  }
}

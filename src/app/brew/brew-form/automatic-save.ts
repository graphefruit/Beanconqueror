import {
  DestroyRef,
  ElementRef,
  inject,
  Injectable,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

import { filter, fromEvent, merge } from 'rxjs';

import type { BrewEvent, Shot } from '../../../brew-session/brew-session';
import { Announcer } from '../../../services/a11y/announcer.service';
import { isField } from '../../../services/a11y/leave-field';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { UIImage } from '../../../services/uiImage';
import { pluralKey } from '../../../stores/core/plural-key';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BrewFormSave } from './brew-form-save';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { FormTyping } from './form-typing';

/** With these the brew goes on, or there is none any more. */
const ENDS: ReadonlySet<BrewEvent['kind']> = new Set([
  'waiting',
  'started',
  'resumed',
  'reset',
]);

/**
 * Counts down to the brew that saves itself, some seconds after its shot, where the user has set
 * that. Whatever somebody does in the form ends it for good: who wants to write something down is
 * not to lose the form over it.
 */
@Injectable()
export class AutomaticSave {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly mode = inject(BREW_FORM_MODE);
  private readonly settings = inject(BrewFormSources).settings;
  private readonly saving = inject(BrewFormSave);
  private readonly typing = inject(FormTyping);
  private readonly images = inject(UIImage);
  private readonly announcer = inject(Announcer);
  private readonly text = appText();
  private readonly language = appLanguage();
  private readonly left = signal<number | undefined>(undefined);
  private ticks: ReturnType<typeof setInterval> | undefined;

  /** Undefined while nothing is counted. */
  public readonly secondsLeft = this.left.asReadonly();

  constructor() {
    inject(BREW_SESSION)
      .events$.pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.kind === 'stopped') {
          this.begin(event.shot);
        } else if (ENDS.has(event.kind)) {
          this.stop();
        }
      });
    merge(
      // A key can open something without a word to the form, such as the camera.
      fromEvent(this.page, 'click', { capture: true }),
      fromEvent(this.page, 'keydown', { capture: true }),
      fromEvent(this.page, 'focusin').pipe(
        filter(({ target }) => isField(target)),
      ),
    )
      .pipe(takeUntilDestroyed())
      .subscribe(() => this.stop());
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** "Not yet", and whatever somebody does with the form. */
  public stop(): void {
    clearInterval(this.ticks);
    this.left.set(undefined);
  }

  private begin({ stoppedBy }: Shot): void {
    const {
      brew_save_automatic_active: isWanted,
      brew_save_automatic_active_delay: seconds,
    } = this.settings();
    const isSaved = stoppedBy === 'saving' || !this.mode.savesItself;
    const isBusy = this.typing.isTyping() || this.images.isPicking();
    if (!isWanted || isSaved || isBusy) {
      return;
    }
    this.stop();
    this.left.set(seconds);
    this.ticks = setInterval(() => this.countDown(), 1000);
    this.announcer.announce(
      this.text(
        pluralKey('BREW_SAVE.COUNTDOWN_SAID', seconds, this.language()),
        {
          count: seconds,
        },
      ),
    );
  }

  private countDown(): void {
    const seconds = this.left() - 1;
    if (this.isCovered()) {
      this.stop();
    } else if (seconds > 0) {
      this.left.set(seconds);
    } else {
      this.stop();
      void this.saving.save('automatic');
    }
  }

  /** A sheet lies over the form, or its live view: somebody is busy there. */
  private isCovered(): boolean {
    return (
      this.page.querySelector('ion-content')?.closest('[inert]') instanceof
      Element
    );
  }
}

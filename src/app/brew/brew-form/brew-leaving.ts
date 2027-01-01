import {
  effect,
  ElementRef,
  inject,
  Injectable,
  Injector,
  untracked,
} from '@angular/core';

import { IonModalToken, ModalController } from '@ionic/angular';

import { QuestionSheetComponent } from '../../../components/ui/question-sheet/question-sheet.component';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { leaveField } from '../../../services/a11y/leave-field';
import {
  injectDiscardGuard,
  type LeaveAnswer,
} from '../../../services/discardGuard/discard-guard';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { storedOne } from '../../../stores/brews/brew-choice-rules';
import type { KeptEntry } from '../../../stores/brews/brew-entry-open-rules';
import { asOpened } from '../../../stores/brews/brew-entry-rules';
import { BREW_SAVED } from '../../../stores/brews/brew-follow-ups';
import {
  leavingOf,
  type LeaveQuestion,
  type Leaving,
} from '../../../stores/brews/brew-leave-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { AutomaticSave } from './automatic-save';
import { BrewDrafts } from './brew-drafts';
import { BrewEntryState } from './brew-entry-state';
import { BrewFormFacts } from './brew-form-facts';
import { BrewFormSave } from './brew-form-save';
import { BREW_SESSION } from './brew-form-session';
import { BrewFormSources } from './brew-form-sources';
import { injectBarInUse } from './form-foot';
import { KeptDraft } from './kept-draft';
import { questionOf, type BrewLeaveAnswer } from './leave-words';
import { LiveLayer } from './live-layer';

/** Then nobody is asked anything. */
const CLOSES: ReadonlySet<Leaving> = new Set<Leaving>(['closes', 'drops']);

/**
 * The ways out of the form of a brew that is not saved: ✕, back, Escape, and on to a page that
 * would open below it. What becomes of the brew says `leavingOf()`; here it is asked, put aside or
 * given up, and the form closes.
 */
@Injectable()
export class BrewLeaving {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly modals = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly clock = inject(AppClock);
  private readonly injector = inject(Injector);
  private readonly session = inject(BREW_SESSION);
  private readonly brew = inject(BrewEntryState);
  private readonly facts = inject(BrewFormFacts);
  private readonly stored = inject(BrewFormSources);
  private readonly draft = inject(KeptDraft);
  private readonly drafts = inject(BrewDrafts);
  private readonly toasts = inject(UIToast);
  private readonly live = inject(LiveLayer);
  private readonly barInUse = injectBarInUse();

  private readonly guard = injectDiscardGuard({
    beforehand: () => this.settle(),
    changed: () => this.isInLiveView() || !CLOSES.has(this.leaving()),
    question: (end) => this.ask(end),
    kept: () => this.keep(),
    discarded: () => this.giveUp(),
    close: () => this.closeAndGoOn(),
    // Fetched late, as whoever saves the brew closes its form through here.
    saving: () => this.injector.get(BrewFormSave).isSaving(),
  });

  /** The brew as it was taken up, where that was the draft. */
  private takenUp: KeptEntry | undefined;
  private hadFocus: Element | null = null;
  /** The page that somebody leaves the form for. */
  private goesTo: (() => unknown) | undefined;

  /** The brew is open. */
  public begin(): void {
    if (this.isDraft()) {
      const brew = this.asKept();
      this.takenUp = { ...brew, entry: asOpened(brew.entry) };
    }
    this.drafts.endMessage();
    this.toasts.closeToast(BREW_SAVED);
  }

  /** ✕; back and Escape come through the modal. */
  public leave(): Promise<boolean> {
    return this.guard.leave();
  }

  /** `open` shows the page once the form has closed. False where that stays open. */
  public async leaveFor(open: () => unknown): Promise<boolean> {
    if (this.goesTo) {
      return false;
    }
    this.goesTo = open;
    try {
      return await this.guard.leave();
    } finally {
      this.goesTo = undefined;
    }
  }

  /** As it would be put aside now. */
  private asKept(): KeptEntry {
    return this.brew.kept(Math.floor(this.clock.now() / 1000));
  }

  /** This brew is the one that waits for the next "+". */
  private isDraft(): boolean {
    return this.draft.get()?.entry.uuid === this.brew.entry().uuid;
  }

  /** Back leads from there to the form first. */
  private isInLiveView(): boolean {
    return !this.goesTo && this.live.isOpen();
  }

  private leaving(): Leaving {
    return leavingOf(this.goesTo ? 'page' : 'close', {
      phase: this.session.state().phase,
      brew: this.asKept(),
      isChanged: this.brew.isBegun(),
      takenUp: this.takenUp,
      draft: this.draft.get(),
    });
  }

  /** What is typed counts, and no brew saves itself from here on. */
  private settle(): void {
    this.hadFocus = document.activeElement;
    leaveField(this.page);
    this.injector.get(AutomaticSave).stop();
    this.clock.tick();
  }

  private async ask(end: AbortSignal): Promise<LeaveAnswer> {
    if (this.isInLiveView()) {
      this.live.close();
      return 'stay';
    }
    const leaving = this.leaving();
    if (typeof leaving === 'string') {
      return leaving === 'keeps' ? 'keep' : 'stay';
    }
    return this.askAbout(leaving, end);
  }

  /** A brew can begin or end meanwhile: then it is another question, and the form stays. */
  private async askAbout(
    question: LeaveQuestion,
    end: AbortSignal,
  ): Promise<LeaveAnswer> {
    const isStillIt = () => {
      const leaving = this.leaving();
      return typeof leaving === 'object' && leaving.about === question.about;
    };
    const over = new AbortController();
    const stop = () => over.abort();
    end.addEventListener('abort', stop);
    const watch = effect(
      () => {
        if (!isStillIt()) {
          untracked(stop);
        }
      },
      { injector: this.injector },
    );
    // It would lie over what the sheet says.
    this.toasts.closeHint();
    let answer: BrewLeaveAnswer | undefined;
    try {
      answer = await QuestionSheetComponent.ask(
        this.modals,
        questionOf(question, {
          ...this.facts.dayWords(),
          machineRunsOn: this.machineRuns(),
          beanName: (uuid) => storedOne(this.stored.choice().beans, uuid)?.name,
        }),
        {
          tablet: this.tablet(),
          end: over.signal,
          above: this.barInUse(),
        },
      );
    } finally {
      watch.destroy();
    }
    if (!isStillIt()) {
      focusWhenShown(this.find('app-brew-bar .main'));
      return 'stay';
    }
    if (answer === 'save') {
      void this.saveAndGoOn();
      return 'stay';
    }
    if (!answer || answer === 'stay') {
      focusWhenShown(
        this.page.contains(this.hadFocus)
          ? (this.hadFocus as HTMLElement)
          : this.find('app-form-head ion-button'),
      );
    }
    return answer ?? 'stay';
  }

  /** Saving closes the form as soon as the brew is stored, and keeps it open else. */
  private async saveAndGoOn(): Promise<void> {
    const { goesTo } = this;
    if (await this.injector.get(BrewFormSave).save()) {
      await goesTo?.();
    }
  }

  /** One that is away may run as well, but nobody knows that. */
  private machineRuns(): boolean {
    const { machine, away } = this.session.sources();
    return machine !== null && !away.includes('machine');
  }

  private find(selector: string): HTMLElement | null {
    return this.page.querySelector<HTMLElement>(selector);
  }

  private keep(): void {
    this.endWait();
    this.drafts.keep(this.asKept());
  }

  private giveUp(): void {
    const leaving = this.leaving();
    this.endWait();
    if (leaving === 'closes') {
      return;
    }
    const brew = this.asKept();
    if (typeof leaving === 'object' && leaving.about === 'draft') {
      void this.drafts.discard(brew);
    } else {
      this.drafts.giveUp(brew);
    }
  }

  /**
   * Nothing begins any more in a form that is left, and the clock of a wait does not go along as
   * a time that somebody typed.
   */
  private endWait(): void {
    if (this.session.offers().has('stopWaiting')) {
      this.session.press('stopWaiting');
    }
  }

  private async closeAndGoOn(): Promise<void> {
    const isDraft = this.isDraft();
    const { goesTo } = this;
    await this.modal?.dismiss({ dismissed: true });
    await goesTo?.();
    if (isDraft) {
      void this.drafts.tellKept();
    }
  }
}

import {
  computed,
  effect,
  ElementRef,
  inject,
  Injectable,
  Injector,
  signal,
} from '@angular/core';

import { IonModalToken } from '@ionic/angular';

import { withinTime } from '../../../classes/withinTime';
import { PHOTO_REMOVED } from '../../../components/photo-add/photo-add.component';
import type { SaveProgress } from '../../../interfaces/brew/brew-bar';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { ReducedMotion } from '../../../services/a11y/reduced-motion.service';
import { appText } from '../../../services/i18n/app-language';
import { UIImage } from '../../../services/uiImage';
import { UIToast } from '../../../services/uiToast';
import type { SavedBrew, SaveWay } from '../../../stores/brews/brew-follow-ups';
import {
  BrewSaveRunner,
  MACHINE_LOG_LIMIT_MS,
} from '../../../stores/brews/brew-save-runner';
import { BREW_EMPTIED } from './brew-emptying';
import { BrewEntryState } from './brew-entry-state';
import { BREW_FORM_MODE } from './brew-form-mode';
import { BREW_SESSION } from './brew-form-session';
import { logReaderOf, MACHINE_OF_BREW } from './form-machine';
import { SAVE_WAITS, type SaveWait } from './head-line';
import { KeptDraft } from './kept-draft';
import { BREW_RESET } from './reset-message';

/** A moment longer than the tick takes to come (--motion-base), so that somebody sees it. */
const TICK_MS = 280;

/** What takes no longer needs no word. All brews are written at once, which can be thousands. */
const SOON_MS: Readonly<Record<SaveWait, number>> = { log: 500, storage: 1000 };

/** Messages that offer something back which the brew is stored without. */
const TAKEN_BACK = [PHOTO_REMOVED, BREW_RESET, BREW_EMPTIED];

/** "Save", in the title row before the brew and in the bar after it. */
const SAVE_KEY = 'app-head-save button, [data-action="save"]';

/** Stores the brew of the form, by hand or by itself, and closes the form then. */
@Injectable()
export class BrewFormSave {
  private readonly page =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly modal = inject(IonModalToken, { optional: true });
  private readonly draft = inject(KeptDraft);
  private readonly runner = inject(BrewSaveRunner);
  private readonly motion = inject(ReducedMotion);
  private readonly announcer = inject(Announcer);
  private readonly toasts = inject(UIToast);
  private readonly images = inject(UIImage);
  private readonly text = appText();
  private readonly mode = inject(BREW_FORM_MODE);
  private readonly session = inject(BREW_SESSION);
  private readonly machine = inject(MACHINE_OF_BREW);
  private readonly brew = inject(BrewEntryState);
  private readonly saving = signal(false);
  private readonly stored = signal(false);
  private readonly waits = signal<readonly SaveWait[]>([]);
  /** The form goes: what is to become of its brew is settled. */
  private isLeft = false;

  /** It holds the brew it has until it is gone, or that could not be stored. */
  public holdsItsBrew(): boolean {
    return this.isLeft || this.saving();
  }

  /** From the tap on until it failed: the form is neither used nor closed meanwhile. */
  public readonly isSaving = this.saving.asReadonly();
  /** For the key that has saved it: a tick stands there for a moment before the form closes. */
  public readonly progress = computed<SaveProgress | undefined>(() => {
    const running = this.saving() ? 'runs' : undefined;
    return this.stored() ? 'done' : running;
  });
  /** What it waits for, once that takes so long that the form has to say it. */
  public readonly waitsFor = computed(() => {
    const [first] = this.waits();
    return this.waits().includes('log') ? 'log' : first;
  });

  constructor() {
    effect(() => {
      const what = this.waitsFor();
      if (what) {
        this.announcer.announce(this.text(SAVE_WAITS[what]));
      }
    });
    this.modal?.addEventListener(
      'ionModalWillDismiss',
      () => (this.isLeft = true),
    );
  }

  /** Resolves once all that follows is done; to false where the brew was not stored and stays. */
  public async save(
    way: Extract<SaveWay, 'byHand' | 'automatic'> = 'byHand',
  ): Promise<boolean> {
    if (this.isLeft) {
      return false;
    }
    if (this.images.isPicking()) {
      await this.images.picked();
    }
    // What these would bring back is stored no more.
    TAKEN_BACK.forEach((key) => this.toasts.closeToast(key));
    const { uuid } = this.brew.entry();
    await this.runner.saveForm({
      way: this.mode.session.stored ? 'edit' : way,
      saving: this.saving,
      closesFirst: true,
      store: () => this.sayWhile('storage', () => this.store()),
      close: () => this.close(uuid),
    });
    if (!this.saving()) {
      focusAfterRender(this.injector, () =>
        this.page.querySelector<HTMLElement>(SAVE_KEY),
      );
    }
    return this.saving();
  }

  private store(): Promise<SavedBrew | undefined> {
    const brew = this.brew.toSave(this.session.endForSaving());
    if (this.mode.session.stored) {
      return this.runner.edit(brew);
    }
    const madeAt = this.brew.entry().machine?.type;
    const readLog = logReaderOf(this.machine, madeAt);
    return this.runner.add({
      ...brew,
      ...(readLog && {
        readMachineLog: () =>
          this.sayWhile('log', () =>
            withinTime(readLog(), MACHINE_LOG_LIMIT_MS, 'No log in time'),
          ),
      }),
    });
  }

  private async sayWhile<T>(what: SaveWait, run: () => Promise<T>): Promise<T> {
    const soon = setTimeout(
      () => this.waits.update((now) => [...now, what]),
      SOON_MS[what],
    );
    try {
      return await run();
    } finally {
      clearTimeout(soon);
      this.waits.update((now) => now.filter((one) => one !== what));
    }
  }

  private async close(uuid: string): Promise<void> {
    this.stored.set(true);
    if (!this.motion.on()) {
      await new Promise((resolve) => setTimeout(resolve, TICK_MS));
    }
    // No draft of it waits any more.
    this.draft.drop(uuid);
    await this.modal?.dismiss({ dismissed: true });
  }
}

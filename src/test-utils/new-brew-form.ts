import {
  DestroyRef,
  inject,
  signal,
  type ComponentRef,
  type Provider,
  type Type,
} from '@angular/core';

import { IonModalToken, ModalController } from '@ionic/angular';

import { ShownMessages } from '../app/brew/brew-form/__tests__/shown-messages';
import { BrewEntryState } from '../app/brew/brew-form/brew-entry-state';
import { BrewFormSave } from '../app/brew/brew-form/brew-form-save';
import { BREW_SESSION } from '../app/brew/brew-form/brew-form-session';
import { BrewNewPage } from '../app/brew/brew-form/brew-new.page';
import { BrewStoredPage } from '../app/brew/brew-form/brew-stored.page';
import type { BrewSurroundings } from '../brew-session/__tests__/brew-surroundings';
import { findElement } from '../brew-session/__tests__/find-element';
import { BrewSessions } from '../brew-session/brew-sessions.service';
import type { BrewFlow } from '../classes/brew/brewFlow';
import type { IBrew } from '../interfaces/brew/iBrew';
import { ThemeService } from '../services/theme/theme.service';
import { UIToast } from '../services/uiToast';
import type { BarTap, BrewFormPage, SavedFacts } from './brew-form-page';
import { BrewingSession } from './brewing-session';

type Page = BrewNewPage | BrewStoredPage;
type PageDialog = Type<Page> & { readonly COMPONENT_ID: string };

/** Fails a spec that asks the new form for more than there is of it. */
export const notBuilt = (): never => {
  throw new Error('The new form of a brew does not have this yet');
};

/** "Save", in the title row before a brew and in the bar after it. */
const SAVE =
  'app-form-head app-head-save button, app-brew-bar [data-action="save"]';

/** The dialog around the form, as far as that closes itself through it. */
function formDialog(modals: ModalController, around: BrewSurroundings) {
  const dialog = new EventTarget();
  const dismiss = async (data: unknown, role?: string) => {
    dialog.dispatchEvent(new CustomEvent('ionModalWillDismiss'));
    const open = [BrewNewPage, BrewStoredPage].find((page) =>
      around.isOpen(page.COMPONENT_ID),
    );
    return modals.dismiss(data, role, open?.COMPONENT_ID);
  };
  return Object.assign(dialog, { dismiss });
}

/** A session with each form, which ends with it. */
function openSession(): BrewingSession {
  const session = new BrewingSession();
  inject(DestroyRef).onDestroy(() => session.dispose());
  return session;
}

/** The form of a new or of a stored brew that is built anew, as it is rendered. */
export class NewBrewForm implements BrewFormPage {
  public static readonly ofNew: PageDialog = BrewNewPage;
  public static readonly ofStored: PageDialog = BrewStoredPage;
  /** What it opens in a dialog of its own that a harness works, too. */
  public static readonly dialogs: readonly Type<unknown>[] = [];
  public static readonly leaves = 'Close';

  /** The question says enough. */
  public static told({ isNew, isUploaded, isAsked }: SavedFacts): string[] {
    if (!isNew) {
      return ['BREW_AFTER.CHANGES_SAVED'];
    }
    const text = isUploaded ? 'BREW_AFTER.SAVED_UPLOADS' : 'BREW_AFTER.SAVED';
    return isAsked ? [] : [text];
  }

  public readonly element: HTMLElement;

  public readonly madeAt = notBuilt;
  public readonly liveValues = notBuilt;

  private readonly saved: jasmine.Spy<BrewFormSave['save']>;

  public constructor(private readonly page: ComponentRef<Page>) {
    this.element = page.location.nativeElement as HTMLElement;
    this.saved = spyOn(
      page.injector.get(BrewFormSave),
      'save',
    ).and.callThrough();
    const dialog = page.injector.get(IonModalToken);
    // It has slid in, a moment after it was opened.
    setTimeout(() =>
      dialog.dispatchEvent(new CustomEvent('ionModalDidPresent')),
    );
  }

  /** As long as nobody runs a brew behind the form, its session only does what its keys say. */
  public static providers(around: BrewSurroundings): Provider[] {
    const told = (message: string) => {
      around.messages.push(message);
      around.toasts.push(message);
      return Promise.resolve();
    };
    return [
      { provide: BrewSessions, useValue: { open: openSession } },
      {
        provide: IonModalToken,
        useFactory: (modals: ModalController) => formDialog(modals, around),
        deps: [ModalController],
      },
      {
        provide: UIToast,
        useValue: Object.assign(new ShownMessages(), {
          showInfoToast: told,
          showActionToast: (message: string) => told(message).then(() => false),
        }),
      },
      {
        provide: ThemeService,
        useValue: { dark: signal(false), darkenStatusBar: () => undefined },
      },
    ];
  }

  /** Whatever is still to come into the form makes a part of it busy. */
  public filled(): boolean {
    return this.element.querySelector('[aria-busy="true"]') === null;
  }

  public brew(): Readonly<IBrew> {
    return this.page.injector.get(BrewEntryState).asBrew();
  }

  /** The live view lies in the form, over its paper, and has the same bar. */
  public front(): HTMLElement {
    return this.element;
  }

  public liveViewOpen(): boolean {
    const view = this.element.querySelector<HTMLElement>('app-live-view');
    return view !== null && !view.hidden;
  }

  public record(flow: BrewFlow): void {
    this.session.records(flow);
  }

  public press(action: BarTap): void {
    if (action === 'reset') {
      return notBuilt();
    }
    if (action === 'start' && this.session.state().phase === 'done') {
      // The next brew begins where nothing lies, as with "Record anew" of the menu.
      this.session.press('reset');
      this.page.changeDetectorRef.detectChanges();
    }
    findElement(
      this.element,
      `app-brew-bar [data-action="${action}"]`,
      `button for "${action}" in the bar`,
    ).click();
  }

  public runs(): boolean {
    return this.element.querySelector('[data-phase=running]') !== null;
  }

  /** No key saves a brew that runs: it is ended first. */
  public async save(): Promise<void> {
    if (this.runs()) {
      this.press('finish');
    }
    (await this.shown(SAVE)).click();
    await this.saved.calls.mostRecent().returnValue;
  }

  /** The element, as soon as the form has drawn it. */
  private async shown(selector: string): Promise<HTMLElement> {
    for (let i = 0; i < 100 && !this.element.querySelector(selector); i++) {
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    return findElement(this.element, selector, selector);
  }

  private get session(): BrewingSession {
    return this.page.injector.get(BREW_SESSION) as BrewingSession;
  }
}

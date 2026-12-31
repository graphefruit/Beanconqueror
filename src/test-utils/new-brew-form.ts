import type { ComponentRef, Type } from '@angular/core';

import { BrewEntryState } from '../app/brew/brew-form/brew-entry-state';
import { BrewNewPage } from '../app/brew/brew-form/brew-new.page';
import { BrewStoredPage } from '../app/brew/brew-form/brew-stored.page';
import { findElement } from '../brew-session/__tests__/find-element';
import type { IBrew } from '../interfaces/brew/iBrew';
import type { BarTap, BrewFormPage } from './brew-form-page';

type Page = BrewNewPage | BrewStoredPage;
type PageDialog = Type<Page> & { readonly COMPONENT_ID: string };

/** Fails a spec that asks the new form for more than there is of it. */
export const notBuilt = (): never => {
  throw new Error('The new form of a brew does not have this yet');
};

/** The form of a new or of a stored brew that is built anew, as it is rendered. */
export class NewBrewForm implements BrewFormPage {
  public static readonly ofNew: PageDialog = BrewNewPage;
  public static readonly ofStored: PageDialog = BrewStoredPage;
  /** What it opens in a dialog of its own that a harness works, too. */
  public static readonly dialogs: readonly Type<unknown>[] = [];

  public readonly element: HTMLElement;

  public readonly madeAt = notBuilt;
  public readonly liveValues = notBuilt;
  public readonly record = notBuilt;
  public readonly save = notBuilt;

  public constructor(private readonly page: ComponentRef<Page>) {
    this.element = page.location.nativeElement as HTMLElement;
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

  public press(action: BarTap): void {
    if (action === 'reset') {
      return notBuilt();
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
}

import {
  ApplicationRef,
  createComponent,
  EnvironmentInjector,
  type ComponentRef,
  type Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type { ModalOptions } from '@ionic/angular';

interface Lifecycle {
  ionViewWillLeave?(): void;
}
interface Closed {
  readonly data?: unknown;
  readonly role?: string;
}

/** A sheet as openSheet() asks Ionic for it, with its content drawn. */
export class DrawnSheet {
  public readonly element = document.createElement('ion-modal');
  public isOpen = true;
  private readonly view: ComponentRef<unknown>;
  private answer: (closed: Closed) => void;
  private readonly closed = new Promise<Closed>(
    (resolve) => (this.answer = resolve),
  );

  constructor(public readonly options: ModalOptions) {
    this.view = createComponent(options.component as Type<unknown>, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    Object.entries(options.componentProps ?? {}).forEach(([name, value]) =>
      this.view.setInput(name, value),
    );
    // Once another spec has loaded the element of Ionic, that hides what it has not opened itself.
    this.element.style.display = 'block';
    Object.assign(this.element, {
      present: () => Promise.resolve(),
      onWillDismiss: () => this.closed,
      dismiss: (data?: unknown, role?: string) => this.close(data, role),
    });
    this.element.append(this.view.location.nativeElement as HTMLElement);
    document.body.append(this.element);
    TestBed.inject(ApplicationRef).attachView(this.view.hostView);
  }

  /** Also as somebody swipes it away: it answers at once, and is gone a moment later. */
  public close(data?: unknown, role = 'gesture'): Promise<boolean> {
    if (this.isOpen) {
      this.isOpen = false;
      (this.view.instance as Lifecycle).ionViewWillLeave?.();
      this.answer({ data, role });
      setTimeout(() => this.remove());
    }
    return Promise.resolve(true);
  }

  public remove(): void {
    if (!this.view.hostView.destroyed) {
      this.view.destroy();
      this.element.remove();
      // As Ionic says it, for whoever watches the page as long as a sheet is there.
      this.element.dispatchEvent(new CustomEvent('ionModalDidDismiss'));
    }
  }

  public all(selector: string): HTMLElement[] {
    return [...this.element.querySelectorAll<HTMLElement>(selector)];
  }

  public find<E extends HTMLElement = HTMLElement>(selector: string): E {
    const found = this.element.querySelector<E>(selector);
    if (!found) {
      throw new Error(`There is no ${selector} in the sheet`);
    }
    return found;
  }

  /** A button by the words on it. */
  public tap(words: string): void {
    const button = this.all('button').find(
      ({ textContent }) => textContent?.trim() === words,
    );
    if (!button) {
      throw new Error(`There is no button "${words}" in the sheet`);
    }
    button.click();
  }
}

/** The ModalController of a spec for whatever opens a sheet; the last one lies on top. */
export class DrawnSheets {
  private readonly all: DrawnSheet[] = [];
  private isOver = false;

  public create(options: ModalOptions): Promise<HTMLIonModalElement> {
    if (this.isOver) {
      // Nothing answers it any more, and it would lie over the elements of later cases.
      return new Promise(() => undefined);
    }
    const sheet = new DrawnSheet(options);
    this.all.push(sheet);
    return Promise.resolve(sheet.element);
  }

  public get open(): readonly DrawnSheet[] {
    return this.all.filter(({ isOpen }) => isOpen);
  }

  public get top(): DrawnSheet {
    const top = this.open.at(-1);
    if (!top) {
      throw new Error('No sheet is open');
    }
    return top;
  }

  /** The case is over: also what is still to come of it is not drawn. */
  public clear(): void {
    this.isOver = true;
    this.all.forEach((sheet) => sheet.remove());
  }
}

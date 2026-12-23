import {
  ApplicationRef,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
  Type,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { drainMicrotasks } from '../../test-utils/fake-clock';
import type {
  DialogOptions,
  DialogScreen,
  DrawnDialog,
} from './brew-surroundings';

/** What Ionic tells the content of a dialog. */
interface Lifecycle {
  ionViewDidEnter?(): void;
  ionViewWillLeave?(): void;
}

/** What a test wants of the dialogs beyond that each is drawn. */
export interface Drawing {
  /** The components that are drawn; a dialog with any other is only noted down. */
  readonly only?: readonly Type<unknown>[];
  /** Called with a view before it has built itself any further. */
  readonly drawn?: (view: unknown) => void;
}

/**
 * Draws the dialogs of the app as Ionic does: each stands in the page with
 * what it is opened with, hears once it has come in and that it is closed, and
 * is gone a frame later. They are no fixtures, as creating a second one of
 * those takes the first out of the page.
 */
export class RenderedDialogs implements DialogScreen {
  /** How long the next dialog takes to come in. */
  public entering: Promise<void> = Promise.resolve();
  /** The dialogs in the order they were shown, each with what it was given. */
  public readonly shown: DialogOptions[] = [];
  private readonly views = new Map<string, ComponentRef<unknown>>();

  public constructor(private readonly drawing: Drawing = {}) {}

  public show(dialog: DialogOptions): DrawnDialog | undefined {
    const { only, drawn } = this.drawing;
    if (only && !only.includes(dialog.component)) {
      return undefined;
    }
    this.shown.push(dialog);
    const view = this.render(dialog);
    this.views.set(dialog.id ?? '', view);
    drawn?.(view.instance);
    return {
      content: view.location.nativeElement as HTMLElement,
      entered: this.enter(view),
    };
  }

  /** The dialog that shows one of these components, while it is open. */
  public open<T>(...components: Type<T>[]): ComponentRef<T> | undefined {
    return [...this.views.values()].find(({ componentType }) =>
      components.includes(componentType as Type<T>),
    ) as ComponentRef<T> | undefined;
  }

  public hide(id: string): void {
    const view = this.views.get(id);
    this.views.delete(id);
    (view?.instance as Lifecycle | undefined)?.ionViewWillLeave?.();
    // It leaves in an animation before it is gone.
    requestAnimationFrame(() => view?.destroy());
  }

  /** Takes away what is still open at the end of a test. */
  public clear(): void {
    this.views.forEach((view) => view.destroy());
    this.views.clear();
  }

  private render({
    component,
    componentProps = {},
  }: DialogOptions): ComponentRef<unknown> {
    const view = createComponent(component, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    for (const [name, value] of Object.entries(componentProps)) {
      view.setInput(name, value);
    }
    const element = view.location.nativeElement as HTMLElement;
    document.body.append(element);
    TestBed.inject(ApplicationRef).attachView(view.hostView);
    // The fields of Ionic take over their names only once, when they load.
    view.changeDetectorRef.detectChanges();
    const scrolled = element.querySelector<HTMLElement>('ion-content');
    if (scrolled) {
      // The dialog around it would give the scrolling part its height.
      Object.assign(scrolled.style, { display: 'block', height: '500px' });
    }
    return view;
  }

  private async enter({ instance }: ComponentRef<unknown>): Promise<void> {
    await this.entering;
    // Ionic lays a view out while it comes in; its graph has no width before.
    await drainMicrotasks();
    (instance as Lifecycle).ionViewDidEnter?.();
  }
}

import {
  ComponentRef,
  DebugElement,
  getDebugNode,
  Provider,
  Type,
} from '@angular/core';
import { By } from '@angular/platform-browser';

import { BrewAddComponent } from '../app/brew/brew-add/brew-add.component';
import { BrewEditComponent } from '../app/brew/brew-edit/brew-edit.component';
import { BrewFlowComponent } from '../app/brew/brew-flow/brew-flow.component';
import type { BrewSurroundings } from '../brew-session/__tests__/brew-surroundings';
import { findElement } from '../brew-session/__tests__/find-element';
import type { BrewFlow } from '../classes/brew/brewFlow';
import { TransformDateDirective } from '../directive/transform-date';
import type { IBrew } from '../interfaces/brew/iBrew';
import { DatetimePopoverComponent } from '../popover/datetime-popover/datetime-popover.component';
import type { BarTap, BrewFormPage, SavedFacts } from './brew-form-page';

type Form = BrewAddComponent | BrewEditComponent;
type FormDialog = Type<Form> & { readonly COMPONENT_ID: string };

/** The form of a new or of a stored brew as it is rendered. */
export class RenderedBrewForm implements BrewFormPage {
  public static readonly ofNew: FormDialog = BrewAddComponent;
  public static readonly ofStored: FormDialog = BrewEditComponent;
  /** What it opens in a dialog of its own that a harness works, too: its live view, and a time. */
  public static readonly dialogs: readonly Type<unknown>[] = [
    BrewFlowComponent,
    DatetimePopoverComponent,
  ];
  public static readonly leaves = 'Back';

  public static told({ isNew }: SavedFacts): string[] {
    return [
      isNew
        ? 'TOAST_BREW_ADDED_SUCCESSFULLY'
        : 'TOAST_BREW_EDITED_SUCCESSFULLY',
    ];
  }

  public readonly element: HTMLElement;
  private readonly form: Form;
  private readonly loaded: jasmine.Spy;

  public constructor(view: ComponentRef<Form>) {
    this.form = view.instance;
    this.element = view.location.nativeElement as HTMLElement;
    this.loaded = spyOn(this.form, 'brewLoaded').and.callThrough();
  }

  public static providers(_around: BrewSurroundings): Provider[] {
    return [];
  }

  public filled(): boolean {
    return this.loaded.calls.any();
  }

  public brew(): Readonly<IBrew> {
    return this.form.data;
  }

  public madeAt(): string {
    return (getDebugNode(this.element) as DebugElement)
      .queryAll(By.directive(TransformDateDirective))
      .map((field) => field.injector.get(TransformDateDirective))
      .find(({ transformDate }) => transformDate !== 'timer').data;
  }

  public front(): HTMLElement {
    return this.liveView() ?? this.element;
  }

  public liveViewOpen(): boolean {
    return this.liveView() !== null;
  }

  public liveValues(): string[] {
    const view = findElement(document.body, 'brew-flow', 'open live view');
    return [...view.querySelectorAll('.cell:not(.time)')].map((cell) =>
      cell.firstElementChild.textContent.trim(),
    );
  }

  public record(flow: BrewFlow): void {
    const { brewBrewing } = this.form;
    brewBrewing.session().load({ measured: {}, flow });
    brewBrewing.checkChanges();
  }

  public press(action: BarTap): void {
    findElement(
      this.element,
      `app-brew-bar [data-action="${action}"]`,
      `button for "${action}" in the bar`,
    ).click();
  }

  public runs(): boolean {
    return this.element.querySelector('[data-phase=running]') !== null;
  }

  public save(): Promise<void> {
    return this.form instanceof BrewAddComponent
      ? this.form.finish()
      : this.form.updateBrew();
  }

  private liveView(): HTMLElement | null {
    return document.querySelector<HTMLElement>('brew-flow');
  }
}

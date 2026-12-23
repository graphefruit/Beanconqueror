import {
  ApplicationRef,
  ComponentRef,
  createComponent,
  EnvironmentInjector,
} from '@angular/core';
import { TestBed } from '@angular/core/testing';

import type {
  BrewSessionDriver,
  BrewSetup,
} from '../brew-session/__tests__/brew-session-driver';
import type {
  DialogOptions,
  DialogScreen,
  DrawnDialog,
} from '../brew-session/__tests__/brew-surroundings';
import { RecordedPressure } from '../brew-session/__tests__/recorded-devices';
import { RenderedBrewDriver } from '../brew-session/__tests__/rendered-brew-driver';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { advance, drainMicrotasks } from './fake-clock';

/** Sensors report about ten times a second, and what comes faster is dropped. */
const REPORT_EVERY_MS = 100;
/** More frames than a view takes to come in or go, and a graph to paint. */
const FRAMES = 5;
/** More turns than the form takes to show its first button. */
const TURNS_TO_A_BUTTON = 500;

/** The buttons in a view by name, which Ionic hands on to the button inside its own. */
export function buttonsIn(view: ParentNode): Map<string, HTMLElement> {
  const buttons = [...view.querySelectorAll<HTMLElement>('ion-button')];
  return new Map(
    buttons.map((button) => [
      button.getAttribute('aria-label') ??
        button.shadowRoot?.querySelector('button')?.getAttribute('aria-label'),
      button,
    ]),
  );
}

/** Shows each dialog with what it is opened with, as Ionic does. */
class Screen implements DialogScreen {
  /** How long the next dialog takes to come in. */
  public entering: Promise<void> = Promise.resolve();
  public readonly shown: DialogOptions[] = [];
  private readonly views = new Map<string, ComponentRef<unknown>>();

  public show(dialog: DialogOptions): DrawnDialog {
    this.shown.push(dialog);
    const view = this.render(dialog);
    this.views.set(dialog.id, view);
    return {
      content: view.location.nativeElement as HTMLElement,
      entered: this.enter(view),
    };
  }

  private async enter(view: ComponentRef<unknown>): Promise<void> {
    await this.entering;
    // Ionic lays a view out while it comes in; its graph has no width before.
    await drainMicrotasks();
    (view.instance as { ionViewDidEnter?(): void }).ionViewDidEnter?.();
  }

  public hide(id: string): void {
    const view = this.views.get(id);
    this.views.delete(id);
    // It leaves in an animation before it is gone.
    requestAnimationFrame(() => view?.destroy());
  }

  public clear(): void {
    this.views.forEach((view) => view.destroy());
    this.views.clear();
  }

  private render(dialog: DialogOptions): ComponentRef<unknown> {
    const view = createComponent(dialog.component, {
      environmentInjector: TestBed.inject(EnvironmentInjector),
    });
    for (const [name, value] of Object.entries(dialog.componentProps ?? {})) {
      view.setInput(name, value);
    }
    const element = view.location.nativeElement as HTMLElement;
    document.body.append(element);
    TestBed.inject(ApplicationRef).attachView(view.hostView);
    view.changeDetectorRef.detectChanges();
    // The dialog around it would give the scrolling part its height.
    Object.assign(element.querySelector('ion-content').style, {
      display: 'block',
      height: '500px',
    });
    return view;
  }
}

/**
 * The form of a new espresso with a pressure sensor, and the full-screen views
 * it opens. The driver runs the brew; here is what the views show and which
 * graph paints.
 */
export class LiveViewHarness {
  public readonly sensor = new RecordedPressure();
  private readonly screen = new Screen();
  public readonly driver: BrewSessionDriver = new RenderedBrewDriver(
    this.screen,
  );
  /** A graph clears its canvas before it paints. */
  private readonly cleared = spyOn(
    CanvasRenderingContext2D.prototype,
    'clearRect',
  ).and.callThrough();

  /** Opens the form; `setup` says what is different. */
  public open(setup: Partial<BrewSetup> = {}): Promise<void> {
    return this.driver.open({
      mode: 'form',
      style: PREPARATION_STYLE_TYPE.ESPRESSO,
      pressure: this.sensor,
      ...setup,
    });
  }

  /** Long enough for a view to come in or go, and for a graph to paint what is new. */
  public async settle(): Promise<void> {
    for (let frame = 0; frame < FRAMES; frame++) {
      await advance();
    }
  }

  /** The sensor sends its next readings, in bar. */
  public send(...bars: number[]): void {
    for (const bar of bars) {
      jasmine.clock().tick(REPORT_EVERY_MS);
      this.sensor.put(bar);
      this.sensor.report();
    }
  }

  /** Every pressure that is recorded, in order. */
  public recorded(): number[] {
    return this.driver
      .result()
      .flow.pressureFlow.map(({ actual_pressure }) => actual_pressure);
  }

  /** Sends readings; the elements whose graph paints them. */
  public async paints(...bars: number[]): Promise<string[]> {
    await this.settle();
    this.cleared.calls.reset();
    this.send(...bars);
    await this.settle();
    const elements = this.cleared.calls
      .all()
      .map(
        ({ object }) =>
          (object as CanvasRenderingContext2D).canvas.closest(
            'brew-flow, brew-brewing-graph',
          )?.localName ?? 'a view that is gone',
      );
    return [...new Set(elements)];
  }

  /** The next view comes in only once the returned function is called. */
  public holdNextView(): () => void {
    let enter: () => void;
    this.screen.entering = new Promise((resolve) => (enter = resolve));
    return enter;
  }

  /** Opens the live view by hand, also while the form still looks for its devices. */
  public openLiveView(): Promise<void> {
    return this.tapInForm('A11Y.MAXIMIZE_FLOW_GRAPH');
  }

  /** Opens the live view with the line that says that the brew is recorded. */
  public openFromRecording(): Promise<void> {
    document.querySelector<HTMLElement>('.recording-row').click();
    return this.settle();
  }

  public openLargeControls(): Promise<void> {
    return this.tapInForm('A11Y.MAXIMIZE_CONTROLS');
  }

  /** Goes back to the form with the button of the live view. */
  public leaveLiveView(): Promise<void> {
    buttonsIn(this.liveView).get('LIVE.BACK').click();
    return this.settle();
  }

  /** The live view, null while it is closed. */
  public get liveView(): HTMLElement | null {
    return document.querySelector('brew-flow');
  }

  public get largeControls(): HTMLElement | null {
    return document.querySelector('app-brew-maximize-controls');
  }

  /** The dialogs in the order they were shown, each with what it was given. */
  public get shown(): readonly DialogOptions[] {
    return this.screen.shown;
  }

  /** Leaves the brew; returns what went wrong unseen and what still goes on. */
  public async close(): Promise<readonly string[]> {
    try {
      return await this.driver.close();
    } finally {
      this.screen.clear();
    }
  }

  private async tapInForm(name: string): Promise<void> {
    const button = () => buttonsIn(document).get(name);
    for (let turn = 0; !button() && turn < TURNS_TO_A_BUTTON; turn++) {
      await drainMicrotasks();
    }
    button().click();
    await this.settle();
  }
}

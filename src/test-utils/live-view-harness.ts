import type {
  BrewSessionDriver,
  BrewSetup,
} from '../brew-session/__tests__/brew-session-driver';
import type { DialogOptions } from '../brew-session/__tests__/brew-surroundings';
import { RecordedPressure } from '../brew-session/__tests__/recorded-devices';
import { RenderedBrewDriver } from '../brew-session/__tests__/rendered-brew-driver';
import { RenderedDialogs } from '../brew-session/__tests__/rendered-dialogs';
import { PREPARATION_STYLE_TYPE } from '../enums/preparations/preparationStyleTypes';
import { advance, drainMicrotasks } from './fake-clock';
import { buttonsIn, tap } from './tap';

/** Sensors report about ten times a second, and what comes faster is dropped. */
const REPORT_EVERY_MS = 100;
/** More frames than a view takes to come in or go, and a graph to paint. */
const FRAMES = 5;
/** More turns than the form takes to show its first button. */
const TURNS_TO_A_BUTTON = 500;

/**
 * The form of a new espresso with a pressure sensor, and the full-screen views
 * it opens. The driver runs the brew; here is what the views show and which
 * graph paints.
 */
export class LiveViewHarness {
  public readonly sensor = new RecordedPressure();
  private readonly dialogs = new RenderedDialogs();
  public readonly driver: BrewSessionDriver = new RenderedBrewDriver(
    this.dialogs,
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
    this.dialogs.entering = new Promise((resolve) => (enter = resolve));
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
    tap(this.liveView, 'LIVE.BACK');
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
    return this.dialogs.shown;
  }

  /** Leaves the brew; returns what went wrong unseen and what still goes on. */
  public async close(): Promise<readonly string[]> {
    try {
      return await this.driver.close();
    } finally {
      this.dialogs.clear();
    }
  }

  private async tapInForm(name: string): Promise<void> {
    const there = () =>
      buttonsIn(document.body).some((button) => button.name === name);
    for (let turn = 0; !there() && turn < TURNS_TO_A_BUTTON; turn++) {
      await drainMicrotasks();
    }
    tap(document.body, name);
    await this.settle();
  }
}

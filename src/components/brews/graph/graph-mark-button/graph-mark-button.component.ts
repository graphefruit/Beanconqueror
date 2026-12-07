import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';

import type { Box } from '../brew-chart-port';

/**
 * The button of a mark the canvas draws, for keyboard and screen reader: a
 * tap on the label reaches the graph, which hides its canvas from screen
 * readers. Until it has the focus it is not seen; with the focus it lies on
 * the label, so the focus ring shows which mark it is, and follows it.
 */
/**
 * How often the focused button follows its label, which a live graph moves
 * as its time axis grows; often enough for a focus ring that stays on it,
 * far below the graph's own frame rate.
 */
export const FOLLOW_MS = 500;

function sameBox(a: Box | null, b: Box | null): boolean {
  return (
    a === b ||
    (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)
  );
}

@Component({
  selector: 'app-graph-mark-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let placed = box();
    <button
      type="button"
      class="mark-button"
      [class.placed]="placed"
      [style.left.px]="placed?.x"
      [style.top.px]="placed?.y"
      [style.width.px]="placed?.w"
      [style.height.px]="placed?.h"
      [attr.aria-label]="name()"
      (focus)="follow()"
      (blur)="stop()"
      (click)="pressed.emit($event)"
    ></button>
  `,
  styles: `
    .mark-button {
      position: absolute;
      left: 0;
      top: 0;
      width: 1px;
      height: 1px;
      padding: 0;
      border: 0;
      overflow: hidden;
      clip-path: inset(50%);
      background: transparent;
    }

    /* Placed only while it has the focus; a tap never gives it the focus. */
    .mark-button.placed {
      clip-path: none;
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: 0;
    }
  `,
})
export class GraphMarkButtonComponent {
  /** The mark's label, its time and what the button does. */
  public readonly name = input.required<string>();
  /** The label's tap box in the graph's host, or null while it is not drawn. */
  public readonly locate = input.required<() => Box | null>();
  public readonly pressed = output<Event>();

  protected readonly box = signal<Box | null>(null, { equal: sameBox });
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  protected follow(): void {
    this.box.set(this.locate()());
    clearInterval(this.timer);
    this.timer = setInterval(() => this.box.set(this.locate()()), FOLLOW_MS);
  }

  protected stop(): void {
    clearInterval(this.timer);
    this.timer = undefined;
    this.box.set(null);
  }
}

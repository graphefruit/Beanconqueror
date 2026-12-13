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
 * How often the button follows its label, which a live graph moves as its
 * time axis grows; far below the graph's own frame rate.
 */
export const FOLLOW_MS = 500;

function sameBox(a: Box | null, b: Box | null): boolean {
  return (
    a === b ||
    (!!a && !!b && a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h)
  );
}

/**
 * The button of a mark the canvas draws, which hides from screen readers: it
 * lies clear on the label's tap box, so a tap on the label is a tap on it,
 * and a screen reader frames the label and finds it by touch. Only the focus
 * ring shows it.
 */
@Component({
  selector: 'app-graph-mark-button',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (box(); as placed) {
      <button
        type="button"
        class="mark-button"
        [style.left.px]="placed.x"
        [style.top.px]="placed.y"
        [style.width.px]="placed.w"
        [style.height.px]="placed.h"
        [attr.aria-label]="name()"
        (click)="pressed.emit($event)"
      ></button>
    }
  `,
  styles: `
    .mark-button {
      position: absolute;
      padding: 0;
      border: 0;
      background: transparent;
    }

    .mark-button:focus-visible {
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

  constructor() {
    const timer = setInterval(() => this.box.set(this.locate()()), FOLLOW_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
  }
}

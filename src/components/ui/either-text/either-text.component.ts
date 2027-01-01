import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/**
 * One of two texts, in the place that the longer of them takes: what stands below keeps its
 * place under the finger when a switch changes the one for the other. Only the one shown is
 * read out.
 */
@Component({
  selector: 'app-either-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <span [class.unseen]="second()">{{ text() }}</span>
    <span [class.unseen]="!second()">{{ other() }}</span>
    @if (room(); as room) {
      <span class="unseen">{{ room }}</span>
    }
  `,
  styles: `
    :host {
      display: grid;
    }

    span {
      grid-area: 1 / 1;
      min-width: 0;
    }

    /* Hidden from screen readers as well. */
    .unseen {
      visibility: hidden;
    }
  `,
})
export class EitherTextComponent {
  public readonly text = input.required<string>();
  public readonly other = input.required<string>();
  /** Shows the other one. */
  public readonly second = input.required<boolean>();
  /** A text that stood here before, whose place is kept. */
  public readonly room = input<string>();
}

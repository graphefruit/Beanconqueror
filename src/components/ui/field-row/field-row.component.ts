import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  input,
  signal,
  viewChild,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { largeText } from '../cell-grid/cell-grid-layout';

let nextId = 0;

/**
 * A single value of a form as a row: its label at the start, the value (the
 * projected control: a field, a switch, stars, a segment) at the end. Both
 * stay side by side while they fit; else the value moves below the label,
 * and at large text it always stands below it. The control takes its name
 * from the label through `labelId`.
 */
@Component({
  selector: 'app-field-row',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe],
  styleUrl: './field-row.component.scss',
  template: `
    <div #row class="amount" [class.stacked]="stacked()">
      <span class="amount-label" [id]="labelId">{{ label() | translate }}</span>
      <span class="amount-in"><ng-content /></span>
    </div>
  `,
})
export class FieldRowComponent {
  /** Translation key of the label. */
  public readonly label = input.required<string>();

  /** The id of the label, for the `aria-labelledby` of the control. */
  public readonly labelId = `bq-field-row-${nextId++}`;

  protected readonly stacked = signal(false);

  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');

  public constructor() {
    // The text size changes the size of the row, so it is measured there.
    afterRenderEffect((onCleanup) => {
      const row = this.row().nativeElement;
      const measure = () =>
        this.stacked.set(
          largeText(
            window.innerWidth,
            parseFloat(getComputedStyle(row).fontSize),
          ),
        );
      measure();
      const resize = new ResizeObserver(measure);
      resize.observe(row);
      onCleanup(() => resize.disconnect());
    });
  }
}

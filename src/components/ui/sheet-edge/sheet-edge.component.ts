import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  viewChild,
} from '@angular/core';

import { isInSight } from '../sheet/in-sight';

/**
 * The upper edge of what scrolls in a sheet, first in its `ion-content` or in the menu of an
 * action sheet: a line below the head or the search as long as something of it lies above.
 */
@Component({
  selector: 'app-sheet-edge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './sheet-edge.component.scss',
  template: `<span #edge [class.more]="!isAtStart()"></span>`,
})
export class SheetEdgeComponent {
  private readonly edge = viewChild.required<ElementRef<HTMLElement>>('edge');

  /** Nothing of the content lies above it. */
  public readonly isAtStart = isInSight(() => this.edge().nativeElement);
}

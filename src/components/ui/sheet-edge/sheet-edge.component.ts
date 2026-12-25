import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  viewChild,
} from '@angular/core';

import { isInSight } from '../sheet/in-sight';

/**
 * The upper edge of what scrolls in a sheet of a brew, first in its `ion-content`: a line below the
 * head or the search as long as something of the content lies above it.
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

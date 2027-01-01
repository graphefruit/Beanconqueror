import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  contentChild,
  input,
} from '@angular/core';

import { VirtualRowDirective } from '../components/virtual-list/virtual-list.component';

/** The list without its scroller: every row is rendered. */
@Component({
  selector: 'app-virtual-list',
  imports: [NgTemplateOutlet],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (item of items(); track item) {
      <ng-container
        [ngTemplateOutlet]="row().template"
        [ngTemplateOutletContext]="{ $implicit: item }"
      />
    }
  `,
})
export class AllRowsComponent {
  public readonly items = input.required<readonly unknown[]>();
  public readonly itemKey = input<unknown>();
  public readonly estimateSize = input<number>();
  public readonly clearOfAddButton = input<boolean>();
  protected readonly row = contentChild.required(VirtualRowDirective);
}

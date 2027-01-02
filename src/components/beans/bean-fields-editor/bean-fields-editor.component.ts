import {
  ChangeDetectionStrategy,
  Component,
  input,
  model,
} from '@angular/core';

import { TranslatePipe } from '@ngx-translate/core';

import { DetailHeadComponent } from '../../ui/detail/detail-head.component';
import { SegmentComponent } from '../../ui/segment/segment.component';
import { ThumbComponent } from '../../ui/thumb/thumb.component';
import { BeanCardLevelsComponent } from '../bean-card-levels/bean-card-levels.component';
import { BeanFieldListComponent } from '../bean-field-list/bean-field-list.component';

/** The tabs of the page of the fields of a bean: its form and its card. */
export type BeanFieldsTab = 'form' | 'card';

const TABS: readonly { value: BeanFieldsTab; label: string }[] = [
  { value: 'form', label: 'FIELDS_TAB_FORM' },
  { value: 'card', label: 'FIELDS_TAB_CARD' },
];

/**
 * The fields of every bean, in the settings: what is recorded and what the card shows, in two
 * tabs below the head that says whose fields they are. A bean has no template and takes nothing
 * over from the last one.
 */
@Component({
  selector: 'app-bean-fields-editor',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BeanCardLevelsComponent,
    BeanFieldListComponent,
    DetailHeadComponent,
    SegmentComponent,
    ThumbComponent,
  ],
  styleUrl: './bean-fields-editor.component.scss',
  template: `
    <app-detail-head
      [name]="'BEAN_DETAIL_TITLE' | translate"
      [titleId]="titleId()"
      [lines]="[['FIELDS_BEAN_FOR_ALL' | translate]]"
    >
      <app-thumb bqLead size="head" icon="beanconqueror-nodo-coffee-bean" />
      <app-segment
        bqBelow
        label="FIELDS_TABS"
        [options]="tabs"
        [value]="tab()"
        (valueChange)="tab.set($event)"
      />
    </app-detail-head>
    <div class="tab first">
      @switch (tab()) {
        @case ('form') {
          <app-bean-field-list [opening]="opening()" />
        }
        @case ('card') {
          <app-bean-card-levels />
        }
      }
    </div>
  `,
})
export class BeanFieldsEditorComponent {
  public readonly tab = model<BeanFieldsTab>('form');
  /** Id of the name, where it names the column of these fields. */
  public readonly titleId = input<string | null>(null);
  /** Changes each time the page is opened. */
  public readonly opening = input(0);

  protected readonly tabs = TABS;
}

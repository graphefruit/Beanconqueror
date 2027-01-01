import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
} from '@angular/core';

import { IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { appText } from '../../../services/i18n/app-language';
import { TakeOver } from '../../../stores/brews/brew-takeover-rules';
import { SheetEdgeComponent } from '../../ui/sheet-edge/sheet-edge.component';
import { SheetHeadComponent } from '../../ui/sheet-head/sheet-head.component';
import { closeSheet } from '../../ui/sheet/open-sheet';
import type { CustomParameters } from '../custom-parameter-editor';
import { FormPreviewComponent } from '../form-preview';

/** The sheet that shows the form of a new brew with the fields of a method or the template. */
@Component({
  selector: 'app-brew-preview-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormPreviewComponent,
    IonContent,
    SheetEdgeComponent,
    SheetHeadComponent,
    TranslatePipe,
  ],
  host: { class: 'bq-page' },
  template: `
    <app-sheet-head
      titleId="brew-field-preview-title"
      [title]="'PREPARATION_FIELDS_PREVIEW_TITLE' | translate: { name: name() }"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <app-brew-field-preview [data]="data()" [takes]="takes()" />
    </ion-content>
  `,
})
export class BrewPreviewSheetComponent {
  private readonly t = appText();

  public readonly data = input.required<CustomParameters>();
  /** What a new brew takes over with these fields. */
  public readonly takes = input.required<TakeOver>();

  /** The method, or "Template". */
  protected readonly name = computed(() => {
    const data = this.data();
    return data instanceof Preparation ? data.name : this.t('FIELDS_TEMPLATE');
  });

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }
}

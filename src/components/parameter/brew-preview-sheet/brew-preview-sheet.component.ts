import { ChangeDetectionStrategy, Component, input } from '@angular/core';

import { IonContent } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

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
  styles: `
    app-brew-field-preview:focus-visible {
      outline: var(--bq-focus-ring-width) solid var(--bq-focus-ring);
      outline-offset: calc(-1 * var(--bq-focus-ring-width));
    }
  `,
  template: `
    <app-sheet-head
      titleId="brew-field-preview-title"
      [title]="'PREPARATION_FIELDS_PREVIEW_TITLE' | translate: { name: name() }"
      (closed)="close($event)"
    />
    <ion-content>
      <app-sheet-edge />
      <!-- Nothing in it takes the focus, without which Safari lets no key roll it. -->
      <app-brew-field-preview
        tabindex="0"
        role="region"
        aria-labelledby="brew-field-preview-title"
        [data]="data()"
        [takes]="takes()"
      />
    </ion-content>
  `,
})
export class BrewPreviewSheetComponent {
  /** Whose fields these are, as the head of the page names them. */
  public readonly name = input.required<string>();
  public readonly data = input.required<CustomParameters>();
  /** What a new brew takes over with these fields. */
  public readonly takes = input.required<TakeOver>();

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }
}

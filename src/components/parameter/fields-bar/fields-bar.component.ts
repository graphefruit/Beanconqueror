import {
  ChangeDetectionStrategy,
  Component,
  computed,
  input,
  output,
} from '@angular/core';

import { IonButton, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { eyeOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../header/header.component';
import { headBelowBar } from '../../header/rolling-heads';
import { DetailHeadComponent } from '../../ui/detail/detail-head.component';

/**
 * The bar of the page of the fields: Back (the content), "Fields", and beside the form an eye
 * that shows it. Once the head of the page has rolled away, whose fields these are stands in
 * the place of the title.
 */
@Component({
  selector: 'app-fields-bar',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [HeaderComponent, IonButton, IonIcon, TranslatePipe],
  styles: `
    /* Where the bar ends between two pixels of the screen, the page would show as a line. */
    app-header.bq-head-goes-on {
      box-shadow: 0 1px 0 var(--bq-head);
    }
  `,
  template: `
    <app-header
      [class.bq-head-goes-on]="!rolled()"
      [title]="'FIELDS_TITLE' | translate"
      [inPane]="beside()"
      [runningName]="head()?.block.name() ?? ''"
      [rolled]="rolled()"
      (runningPressed)="toTop()"
    >
      <ng-content
        select="[header-slot=start]"
        ngProjectAs="[header-slot=start]"
      />
      @if (previewable()) {
        <ion-button
          header-slot="end"
          fill="clear"
          aria-haspopup="dialog"
          [attr.aria-label]="'FIELDS_PREVIEW_OPEN' | translate"
          (click)="previewed.emit()"
        >
          <ion-icon slot="icon-only" name="eye-outline" aria-hidden="true" />
        </ion-button>
      }
    </app-header>
  `,
})
export class FieldsBarComponent {
  /** The form is being set, so it can be looked at. */
  public readonly previewable = input(false);
  public readonly previewed = output<void>();
  /** In the column beside the overview, which has the heading of the page. */
  public readonly beside = input(false);

  protected readonly head = headBelowBar(DetailHeadComponent);
  protected readonly rolled = computed(() => this.head()?.rolled());

  public constructor() {
    addIcons({ eyeOutline });
  }

  protected toTop(): void {
    void this.head()?.element.closest('ion-content')?.scrollToTop(0);
  }
}

import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { FieldsOverviewComponent } from './fields-overview.component';

/**
 * Views of the brew card: the template, with whom it applies to, and every current method
 * with how full its card is and whether it has a brew yet. A row opens the tab "Card".
 */
@Component({
  selector: 'app-card-views-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    FieldsOverviewComponent,
    IonHeader,
    IonBackButton,
    IonContent,
  ],
  template: `
    <ion-header>
      <app-header [title]="'CARD_VIEWS_TITLE' | translate">
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/brews"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <app-fields-overview mode="views" />
    </ion-content>
  `,
})
export class CardViewsPage {}

export default CardViewsPage;

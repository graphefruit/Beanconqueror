import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';

/** The shots of a machine as they are pulled. */
@Component({
  selector: 'app-barista-live',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    HeaderComponent,
    IonBackButton,
    IonContent,
    IonHeader,
    TranslatePipe,
  ],
  template: `
    <ion-header>
      <app-header singleLine [title]="'NAV_BARISTAMODE_SECTION' | translate">
        <ion-back-button
          header-slot="start"
          icon="beanconqueror-chevron-back"
          [attr.aria-label]="'BACK' | translate"
          defaultHref="/home/profile"
        />
      </app-header>
    </ion-header>
    <ion-content />
  `,
})
export class BaristaLivePage {}

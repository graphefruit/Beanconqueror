import { ChangeDetectionStrategy, Component } from '@angular/core';

import {
  IonBackButton,
  IonCard,
  IonCardHeader,
  IonContent,
  IonHeader,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';

@Component({
  selector: 'credits',
  templateUrl: './credits.component.html',
  styleUrls: ['./credits.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    IonCard,
    IonCardHeader,
    HeaderComponent,
  ],
})
export class CreditsComponent {}

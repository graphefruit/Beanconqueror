import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { InfoHelpComponent } from './info-help.component';

@Component({
  selector: 'info',
  templateUrl: './info.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    InfoHelpComponent,
  ],
})
export class InfoComponent {}

export default InfoComponent;

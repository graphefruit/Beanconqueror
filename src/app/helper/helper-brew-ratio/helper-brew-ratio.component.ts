import { ChangeDetectionStrategy, Component } from '@angular/core';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { BrewRatioCardComponent } from '../../../components/brew-ratio-card/brew-ratio-card.component';
import { HeaderComponent } from '../../../components/header/header.component';

@Component({
  selector: 'helper-brew-ratio',
  templateUrl: './helper-brew-ratio.component.html',
  styleUrls: ['./helper-brew-ratio.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BrewRatioCardComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
  ],
})
export class HelperBrewRatioComponent {}

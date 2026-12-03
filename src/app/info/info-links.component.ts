import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';

import { IonCard, IonIcon, IonItem, IonLabel } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForwardOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

/** The legal pages, about, contact, licences and logs. */
@Component({
  selector: 'app-info-links',
  templateUrl: './info-links.component.html',
  styleUrl: './info-links.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TranslatePipe, IonCard, IonItem, IonLabel, IonIcon],
})
export class InfoLinksComponent {
  constructor() {
    addIcons({ chevronForwardOutline });
  }
}

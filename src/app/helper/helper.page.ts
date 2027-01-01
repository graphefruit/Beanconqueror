import { ChangeDetectionStrategy, Component } from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { RowLinkDirective } from '../../directive/row-link.directive';
import { SectionCardComponent } from '../settings/group/section-card.component';

/**
 * The calculations of the profile: a row for each calculator, which
 * opens it as a page of its own. They stay available while the water section
 * is off, to check a bought water without adding it.
 */
@Component({
  selector: 'helper',
  templateUrl: './helper.page.html',
  styleUrl: './helper.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    SectionCardComponent,
    TranslatePipe,
    HeaderComponent,
    RowLinkDirective,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class HelperPage {
  protected readonly rows = [
    {
      link: '/helper/brew-ratio',
      title: 'PAGE_HELPER_BREW_RATIO',
      description: 'PAGE_HELPER_BREW_RATIO_DESCRIPTION',
    },
    {
      link: '/helper/water-hardness',
      title: 'PAGE_HELPER_WATER_HARDNESS',
      description: 'PAGE_HELPER_WATER_HARDNESS_DESCRIPTION',
    },
  ] as const;
}

export default HelperPage;

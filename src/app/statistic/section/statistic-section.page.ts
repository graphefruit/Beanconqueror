import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { BarTitleComponent } from '../../../components/list-head/bar-title.component';
import {
  isStatisticPage,
  StatisticPageId,
} from '../../../stores/statistics/statistic-card-rules';
import { routePath, statisticBase } from '../statistic-base';
import { PAGE_TITLES } from '../statistic-view';
import { StatisticSectionComponent } from './statistic-section.component';

/**
 * A page of the statistics on its own: its title, "‹ Statistics"
 * back to the overview, and its content.
 */
@Component({
  selector: 'statistic-section',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    BarTitleComponent,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    StatisticSectionComponent,
  ],
  template: `
    <ion-header>
      <app-header>
        <ion-back-button
          header-slot="start"
          icon="chevron-back-outline"
          [attr.aria-label]="
            'LIST_HEAD_BACK_TO'
              | translate: { name: 'NAV_STATISTICS' | translate }
          "
          [defaultHref]="base"
        />
        <app-bar-title
          header-title
          [title]="title | translate"
          titleId="statistic-section-title"
        />
      </app-header>
    </ion-header>
    <ion-content>
      <app-statistic-section class="page" [page]="page" [base]="base" />
    </ion-content>
  `,
  styleUrl: '../statistic.page.scss',
})
export class StatisticSectionPage {
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly base = statisticBase(routePath(this.route));
  protected readonly page: StatisticPageId;
  protected readonly title: string;

  public constructor() {
    const param = this.route.paramMap.get('page');
    // The route lets only the five pages through.
    this.page = isStatisticPage(param) ? param : 'general';
    this.title = PAGE_TITLES[this.page];
  }
}

export default StatisticSectionPage;

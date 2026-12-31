import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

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
import { BarTitleComponent } from '../../components/list-head/bar-title.component';
import { SplitViewComponent } from '../../components/ui/split-view/split-view.component';
import { RowLinkDirective } from '../../directive/row-link.directive';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import {
  STATISTIC_PAGES,
  StatisticPageId,
} from '../../stores/statistics/statistic-card-rules';
import { StatisticStore } from '../../stores/statistics/statistic.store';
import { StatisticRangeRowComponent } from './range/statistic-range-row.component';
import { StatisticSectionComponent } from './section/statistic-section.component';
import { routePath, statisticBase, statisticOrigin } from './statistic-base';
import { injectStatisticTexts } from './statistic-texts';
import { PAGE_TITLES, Quantity, quantity, words } from './statistic-view';

/**
 * The overview "Statistics": the period as one row and the five
 * pages as rows, each with its number in the period. On a wide tablet the
 * chosen page stands beside the overview, and the period only there.
 */
@Component({
  selector: 'statistic',
  templateUrl: './statistic.page.html',
  styleUrls: ['./statistic.page.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-split-page]': 'split()' },
  imports: [
    NgTemplateOutlet,
    TranslatePipe,
    BarTitleComponent,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
    RowLinkDirective,
    SplitViewComponent,
    StatisticRangeRowComponent,
    StatisticSectionComponent,
  ],
})
export class StatisticPage {
  private readonly store = inject(StatisticStore);
  private readonly texts = injectStatisticTexts();
  protected readonly split = inject(TabletLayoutService).split;

  protected readonly base = statisticBase(
    routePath(inject(ActivatedRoute).snapshot),
  );
  protected readonly origin = statisticOrigin(this.base);
  /** The page beside the overview on a wide tablet. */
  protected readonly selected = signal<StatisticPageId>('general');

  protected readonly rows = computed(() => {
    const texts = this.texts();
    const counts = this.store.overview();
    const amounts: Record<StatisticPageId, [Quantity, number]> = {
      general: ['KEY_FIGURES', counts.general],
      brews: ['BREWS', counts.brews],
      beans: [
        this.store.beanScope() === 'active' ? 'ACTIVE_BEANS' : 'BEANS',
        counts.beans,
      ],
      preps: ['PREPARATIONS', counts.preps],
      mills: ['MILLS', counts.mills],
    };
    return STATISTIC_PAGES.map((page) => ({
      page,
      link: `${this.base}/${page}`,
      title: texts.translate(PAGE_TITLES[page]),
      count: words(texts, quantity(...amounts[page], texts.language)),
    }));
  });
  protected readonly selectedTitle = computed(() =>
    this.texts().translate(PAGE_TITLES[this.selected()]),
  );
}

export default StatisticPage;

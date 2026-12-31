import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonList,
  IonToggle,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { BarTitleComponent } from '../../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../../components/list-head/list-head.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import {
  FieldsPreviewSplitComponent,
  SplitView,
} from '../../../components/ui/fields-preview-split/fields-preview-split.component';
import { sheetFrame } from '../../../components/ui/sheet/open-sheet';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../../components/ui/toggle-list/toggle-list.component';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { isStatisticPage } from '../../../stores/statistics/statistic-card-rules';
import { HomeBlocksComponent } from '../../dashboard/home-blocks/home-blocks.component';
import { openChoice } from '../../settings/group/open-choice';
import { BEAN_DATE_FIELDS } from '../../settings/sections/settings-statistics.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { StatisticSectionComponent } from '../section/statistic-section.component';
import { routePath, statisticBase } from '../statistic-base';
import { injectStatisticTexts } from '../statistic-texts';
import { PAGE_TITLES } from '../statistic-view';
import {
  cardTexts,
  CustomizedPage,
  statisticCardList,
} from './statistic-card-list';
import { StatisticCardSheetComponent } from './statistic-card-sheet.component';

/**
 * "{Page} customize" (in the pattern of the fields of a method):
 * one list of the cards of the page with a switch and a handle each, a tap
 * opens the sheet of a card with "Up" and "Down"; the preview shows the cards
 * switched on in their order; below the list the one setting of the page.
 * "Customize Home" lists the blocks of Home the same way.
 */
@Component({
  selector: 'statistic-customize',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    FieldsPreviewSplitComponent,
    HeaderComponent,
    BarTitleComponent,
    ListHeadComponent,
    ChoiceRowComponent,
    ToggleListComponent,
    StatisticSectionComponent,
    HomeBlocksComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonToggle,
  ],
  templateUrl: './statistic-customize.page.html',
  styleUrl: './statistic-customize.page.scss',
})
export class StatisticCustomizePage {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly openChoice = openChoice();
  private readonly texts = injectStatisticTexts();
  private readonly route = inject(ActivatedRoute).snapshot;
  protected readonly split = inject(TabletLayoutService).split;
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;

  protected readonly base = statisticBase(routePath(this.route));
  protected readonly page: CustomizedPage;
  /** Where Back leads when the stack holds nothing before. */
  protected readonly backHref: string;
  protected readonly view = signal<SplitView>('list');

  private readonly cards = statisticCardList(() => this.page, this.editor);
  private readonly order = this.cards.order;
  public readonly rows = computed(() =>
    this.order().map((card): ToggleListRow => {
      const texts = cardTexts(card.id);
      const name = this.texts().translate(texts.title);
      const hint = texts.hint ? this.texts().translate(texts.hint) : undefined;
      return {
        key: card.id,
        name,
        hint,
        say: hint ? `${name}, ${hint}` : name,
        on: card.on,
      };
    }),
  );
  protected readonly pageName = computed(() =>
    this.texts().translate(
      this.page === 'home' ? 'NAV_HOME' : PAGE_TITLES[this.page],
    ),
  );
  protected readonly count = computed(() =>
    this.texts().translate('STATISTIC_CARDS_ON_PAGE_COUNT', {
      count: this.order().filter((card) => card.on).length,
      total: this.order().length,
    }),
  );
  protected readonly dateField = computed(() =>
    choiceLabel(BEAN_DATE_FIELDS, this.settings().statistics.bean_date_field),
  );

  public constructor() {
    const param = this.route.paramMap.get('page');
    // The routes let only the five pages and Home through.
    if (this.route.data?.page === 'home') {
      this.page = 'home';
      this.backHref = '/home/dashboard';
    } else {
      this.page = isStatisticPage(param) ? param : 'general';
      this.backHref = `${this.base}/${this.page}`;
    }
  }

  public readonly switchCard = this.cards.switchCard;
  public readonly move = this.cards.move;

  /** The sheet of a card: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(key: string): Promise<void> {
    const sheet = await this.modalController.create({
      component: StatisticCardSheetComponent,
      cssClass: 'bq-sheet',
      ...sheetFrame(this.tablet()),
      componentProps: { page: this.page, key },
    });
    await sheet.present();
    await sheet.onWillDismiss();
    // Back on the row of the card, wherever it moved to.
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(
            `#statistic-card-${CSS.escape(key)} .open`,
          )
          ?.focus(),
      { injector: this.injector },
    );
  }

  protected async chooseDateField(): Promise<void> {
    const current = this.settings().statistics.bean_date_field;
    const field = await this.openChoice(
      this.texts().translate('PAGE_SETTINGS_STATISTIC_BEAN_DATE_FIELD'),
      BEAN_DATE_FIELDS,
      current,
    );
    if (field !== undefined && field !== current) {
      await this.editor.change({ statistics: { bean_date_field: field } });
    }
  }
}

export default StatisticCustomizePage;

import { NgTemplateOutlet } from '@angular/common';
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
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
  IonSegment,
  IonSegmentButton,
  IonToggle,
  ModalController,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { ReorderMove } from '../../../components/reorder-buttons/reorder-buttons.component';
import { ChoiceRowComponent } from '../../../components/ui/choice-row/choice-row.component';
import { choiceLabel } from '../../../components/ui/choice-sheet/choice-sheet.component';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../../components/ui/toggle-list/toggle-list.component';
import { TabPanelDirective } from '../../../directive/tab-panel.directive';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  cardOrder,
  CardPlace,
  cardsSetting,
  isStatisticPage,
  moveCard,
  STATISTIC_CARDS,
  StatisticPageId,
  switchCard,
} from '../../../stores/statistics/statistic-card-rules';
import { openChoice } from '../../settings/group/open-choice';
import { BEAN_DATE_FIELDS } from '../../settings/sections/settings-statistics.component';
import { SettingsEditor } from '../../settings/settings-editor';
import { StatisticSectionComponent } from '../section/statistic-section.component';
import { routePath, statisticBase } from '../statistic-base';
import { injectStatisticTexts } from '../statistic-texts';
import { CARD_TITLES, PAGE_TITLES } from '../statistic-view';
import {
  StatisticCardSheetComponent,
  StatisticCardSheetHost,
} from './statistic-card-sheet.component';

/**
 * "{Page} customize" (V5 T11, in the pattern of the fields of a method, T9):
 * one list of the cards of the page with a switch and a handle each, a tap
 * opens the sheet of a card with "Up" and "Down"; the preview shows the cards
 * switched on in their order; below the list the one setting of the page.
 */
@Component({
  selector: 'statistic-customize',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    NgTemplateOutlet,
    FormsModule,
    TranslatePipe,
    TabPanelDirective,
    HeaderComponent,
    ChoiceRowComponent,
    ToggleListComponent,
    StatisticSectionComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonSegment,
    IonSegmentButton,
    IonLabel,
    IonList,
    IonItem,
    IonToggle,
  ],
  templateUrl: './statistic-customize.page.html',
  styleUrl: './statistic-customize.page.scss',
})
export class StatisticCustomizePage implements StatisticCardSheetHost {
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
  protected readonly page: StatisticPageId;
  protected readonly view = signal<'cards' | 'preview'>('cards');

  private readonly order = computed(() =>
    cardOrder(this.settings().statistics.cards, STATISTIC_CARDS[this.page]),
  );
  public readonly rows = computed(() =>
    this.order().map((card): ToggleListRow => {
      const name = this.texts().translate(CARD_TITLES[card.id]);
      return { key: card.id, name, say: name, on: card.on };
    }),
  );
  protected readonly pageName = computed(() =>
    this.texts().translate(PAGE_TITLES[this.page]),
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
    // The route lets only the five pages through.
    this.page = isStatisticPage(param) ? param : 'general';
  }

  public async switchCard(key: string, on: boolean): Promise<void> {
    await this.save(switchCard(this.order(), key, on));
  }

  public async move({ from, to }: ReorderMove): Promise<void> {
    await this.save(moveCard(this.order(), from, to));
  }

  /** The cards of this page, all with their places; other pages keep theirs. */
  private async save(order: readonly CardPlace[]): Promise<void> {
    await this.editor.change({ statistics: { cards: cardsSetting(order) } });
  }

  /** The sheet of a card: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(key: string): Promise<void> {
    const sheet = await this.modalController.create({
      component: StatisticCardSheetComponent,
      cssClass: 'bq-sheet',
      ...(this.tablet() ? {} : { breakpoints: [0, 1], initialBreakpoint: 1 }),
      componentProps: { list: this, key },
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

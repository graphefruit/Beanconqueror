import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';

import { IonContent, IonIcon, ModalController } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  chevronForwardOutline,
  closeOutline,
  giftOutline,
} from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';
import moment from 'moment';

import { Brew } from '../../../classes/brew/brew';
import { BREW_ACTION } from '../../../enums/brews/brewAction';
import { environment } from '../../../environments/environment';
import { IBean } from '../../../interfaces/bean/iBean';
import { IPreparation } from '../../../interfaces/preparation/iPreparation';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import { UnwrappedService } from '../../../services/unwrapped/unwrapped.service';
import { BeanRole } from '../../../stores/beans/bean-action-rules';
import {
  BeanUsageStore,
  NO_USAGE,
} from '../../../stores/beans/bean-usage.store';
import { BeanStore } from '../../../stores/beans/bean.store';
import { PackGroupStore } from '../../../stores/beans/pack-group.store';
import {
  BrewOverviewStore,
  toLegacyBrew,
} from '../../../stores/brews/brew-overview.store';
import { unwrappedYear } from '../../../stores/brews/unwrapped-visibility-rules';
import { AppClock } from '../../../stores/core/app-clock';
import { numberText } from '../../../stores/core/number-text';
import { DeepReadonly } from '../../../stores/core/read-only';
import {
  almostEmptyBeans,
  HOME_CARDS,
  HOME_LOW_BEANS,
  HOME_ROWS,
  HomeCardId,
  homeStock,
  repeatRows,
  repeatWhen,
  sinceLast,
  sinceText,
} from '../../../stores/home/home-rules';
import { MillStore } from '../../../stores/mills/mill.store';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../../stores/preparations/preparation.store';
import { cardOrder } from '../../../stores/statistics/statistic-card-rules';
import { BeanCardComponent } from '../../beans/bean-card/bean-card.component';
import { BeanMenu } from '../../beans/bean-menu';
import { BrewCards } from '../../brew/brew-card-row/brew-cards';
import { BrewCardComponent } from '../../brew/brew-card/brew-card.component';
import { BrewMenu } from '../../brew/brew-menu';
import { SettingsEditor } from '../../settings/settings-editor';
import { injectStatisticTexts } from '../../statistic/statistic-texts';
import { quantity, words } from '../../statistic/statistic-view';
import { UnwrappedModalComponent } from '../../unwrapped/unwrapped-modal.component';
import {
  HomeRepeatRowsComponent,
  RepeatRowView,
} from '../home-repeat-rows/home-repeat-rows.component';
import { HomeRepeatSheetComponent } from '../home-repeat-sheet/home-repeat-sheet.component';

type BeanEntry = DeepReadonly<IBean>;

/**
 * The blocks of Home in the order and choice of "Customize Home": the
 * recap of the year, "Repeat" (the newest brew of each method), the last
 * brews, the beans almost empty and one card of figures that opens the
 * statistics. A block without content leaves no gap. As a preview it shows
 * the same, out of reach of touch, keyboard and screen readers.
 */
@Component({
  selector: 'app-home-blocks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[attr.inert]': "preview() ? '' : null" },
  styleUrl: './home-blocks.component.scss',
  imports: [
    TranslatePipe,
    RouterLink,
    IonIcon,
    BrewCardComponent,
    BeanCardComponent,
    HomeRepeatRowsComponent,
  ],
  templateUrl: './home-blocks.component.html',
})
export class HomeBlocksComponent {
  private readonly modalController = inject(ModalController);
  private readonly unwrapped = inject(UnwrappedService);
  private readonly uiToast = inject(UIToast);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly brewMenu = inject(BrewMenu);
  private readonly beanMenu = inject(BeanMenu);
  private readonly overview = inject(BrewOverviewStore).overview;
  private readonly beans = inject(BeanStore).entries;
  private readonly usage = inject(BeanUsageStore).usage;
  private readonly packGroups = inject(PackGroupStore);
  private readonly mills = inject(MillStore).entries;
  private readonly preparations = inject(PreparationStore).entries;
  private readonly clock = inject(AppClock);
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly editor = new SettingsEditor();
  private readonly settings = this.editor.settings;
  private readonly texts = injectStatisticTexts();

  /** In the preview of "Customize Home". */
  public readonly preview = input(false);
  /** The level of the heads of the blocks: 3 below the head "Preview". */
  public readonly level = input<2 | 3>(2);

  protected readonly cards = new BrewCards(
    signal('compact'),
    signal(inject(IonContent, { optional: true }) ?? undefined),
    signal(undefined),
  );
  /** The key of the open bean card. */
  protected readonly openBean = signal<string | null>(null);
  protected readonly beanMenuFor = signal<string | null>(null);

  /** The blocks switched on, in their order. */
  protected readonly shown = computed((): readonly HomeCardId[] =>
    cardOrder(this.settings().statistics?.cards, HOME_CARDS)
      .filter((card) => card.on)
      .map((card) => card.id),
  );

  protected readonly recapYear = computed(() =>
    unwrappedYear({
      forced: !!environment.SHOW_UNWRAPPED,
      now: new Date(this.clock.today()),
      hiddenYear: this.settings().statistics?.recap_hidden,
      hasDataInYear: (year) => this.unwrapped.hasUnwrappedData(year),
    }),
  );

  private readonly freezing = computed(
    () => !!this.settings().freeze_coffee_beans,
  );
  private readonly language = computed(() => this.texts().language);
  private readonly t = appText();

  /** Of each open method its newest brew, the one brewed with last first. */
  private readonly repeatAll = computed(() => {
    const beans = new Map(
      this.beans().map((bean) => [bean.config.uuid, bean] as const),
    );
    const methods = new Map(
      this.preparations()
        .filter((preparation) => !preparation.finished)
        .map((preparation) => [preparation.config.uuid, preparation] as const),
    );
    return repeatRows(
      this.overview().newestByMethod,
      new Set(methods.keys()),
      beans,
      this.freezing(),
    ).flatMap((row) => {
      const method = methods.get(row.brew.method_of_preparation as string);
      return method
        ? [this.repeatView(toLegacyBrew(row.brew), method, row)]
        : [];
    });
  });
  protected readonly repeat = computed(() =>
    this.repeatAll().slice(0, HOME_ROWS),
  );
  protected readonly repeatMore = computed(
    () => this.repeatAll().length > HOME_ROWS,
  );

  /**
   * New brew instances after every change of the brews, beans, grinders and
   * preparation methods, so that each card reads their current state.
   */
  protected readonly brews = computed(() => {
    this.beans();
    this.mills();
    this.preparations();
    return this.overview().recent.map(toLegacyBrew);
  });
  protected readonly allBrews = computed(() => {
    const count = this.overview().count;
    return count > this.brews().length
      ? this.t('HOME_ALL_BREWS', {
          count: numberText(count, this.language(), { max: 0 }),
        })
      : '';
  });

  private readonly lowAll = computed(() => {
    const usage = this.usage();
    return almostEmptyBeans(
      this.beans(),
      (uuid) => usage.get(uuid) ?? NO_USAGE,
      this.packGroups.groups(),
    );
  });
  protected readonly low = computed(() =>
    this.lowAll().slice(0, HOME_LOW_BEANS),
  );
  protected readonly lowMore = computed(
    () => this.lowAll().length > HOME_LOW_BEANS,
  );

  /** The figures of the card of the statistics, as shown and as said. */
  protected readonly figures = computed(() => {
    const texts = this.texts();
    const week = words(
      texts,
      quantity('BREWS', this.overview().week, texts.language),
    );
    const since = sinceLast(
      this.overview().lastBrewAt,
      Math.floor(this.clock.now() / 1000),
    );
    const last = since ? sinceText(since, texts.language) : undefined;
    const stock = homeStock(this.beans(), this.usage());
    const beans = words(texts, quantity('BEANS', stock.beans, texts.language));
    const kilos = Math.round(stock.grams / 100) / 10;
    const kilosShown = `${numberText(kilos, texts.language, { max: 1 })}\u00a0kg`;
    const kilosSaid = words(
      texts,
      quantity('KILOGRAMS', kilos, texts.language),
    );
    const frozen =
      stock.frozenGrams >= 1
        ? this.t('HOME_FROZEN', {
            weight: `${numberText(Math.round(stock.frozenGrams), texts.language, { max: 0 })}\u00a0g`,
          })
        : '';
    const said = [
      this.t('HOME_STATS_OPEN'),
      `${this.t('HOME_THIS_WEEK')} ${week}`,
      last ? `${this.t('HOME_LAST_COFFEE')} ${last.said}` : '',
      `${this.t('HOME_STOCK')} ${beans}, ${kilosSaid}`,
      frozen,
    ].filter((part) => part !== '');
    return {
      week,
      last: last?.shown ?? '–',
      stock: `${beans} · ${kilosShown}`,
      frozen,
      said: said.join(', '),
    };
  });

  public constructor() {
    addIcons({ chevronForwardOutline, closeOutline, giftOutline });
  }

  /**
   * Opens the recap; once it closes, the row stays away from Home until the
   * next December and the focus moves on to the next block.
   */
  protected async openRecap(year: number): Promise<void> {
    let stats = this.unwrapped.getUnwrappedData(year);
    if (!stats && environment.SHOW_UNWRAPPED) {
      const [first] = this.unwrapped.getAvailableYears();
      stats =
        first === undefined ? stats : this.unwrapped.getUnwrappedData(first);
    }
    if (stats) {
      const modal = await this.modalController.create({
        component: UnwrappedModalComponent,
        componentProps: { stats },
      });
      await modal.present();
      await modal.onDidDismiss();
    }
    const next = this.nextBlock('home.recap');
    if (await this.editor.change({ statistics: { recap_hidden: year } })) {
      this.focusLater(next);
    }
  }

  /** "×": the recap goes until the next December; the message can undo it. */
  protected async hideRecap(year: number): Promise<void> {
    const before = this.settings().statistics?.recap_hidden ?? 0;
    const next = this.nextBlock('home.recap');
    if (!(await this.editor.change({ statistics: { recap_hidden: year } }))) {
      return;
    }
    this.focusLater(next);
    if (await this.uiToast.showUndoToast('HOME_RECAP_HIDDEN')) {
      await this.editor.change({ statistics: { recap_hidden: before } });
      this.focusLater(() =>
        this.host.querySelector<HTMLElement>('.recap .open'),
      );
    }
  }

  /** Focuses `target` after the next render, unless Home is gone by then. */
  private focusLater(target: () => HTMLElement | null): void {
    if (!this.destroyRef.destroyed) {
      focusAfterRender(this.injector, target);
    }
  }

  /** The first button of the block after `id`, or the row "Customize Home". */
  private nextBlock(id: HomeCardId): () => HTMLElement | null {
    const after = this.shown().slice(this.shown().indexOf(id) + 1);
    return () => {
      for (const block of after) {
        const found = this.host.querySelector<HTMLElement>(
          `[data-block="${block}"] button, [data-block="${block}"] ion-item`,
        );
        if (found) {
          return found;
        }
      }
      return this.host.querySelector<HTMLElement>('.customize');
    };
  }

  /** Repeats the brew of a row, as "Repeat" on its card. */
  protected async repeatBrew(uuid: string): Promise<void> {
    const stored = this.overview().newestByMethod;
    for (const brew of stored.values()) {
      if ((brew.config as { uuid?: string } | undefined)?.uuid === uuid) {
        await this.brewMenu.run(toLegacyBrew(brew), BREW_ACTION.REPEAT);
        return;
      }
    }
  }

  protected async allRepeat(): Promise<void> {
    const uuid = await HomeRepeatSheetComponent.pick(
      this.modalController,
      this.tablet(),
      this.t('REPEAT'),
      this.repeatAll(),
    );
    if (uuid) {
      await this.repeatBrew(uuid);
    }
  }

  protected toggleBean(uuid: string): void {
    this.openBean.update((open) => (open === uuid ? null : uuid));
  }

  protected async actOnBean(
    bean: BeanEntry,
    role: string | undefined,
  ): Promise<void> {
    await this.beanMenu.run(bean, role as BeanRole | undefined);
  }

  protected async moreOfBean(bean: BeanEntry): Promise<void> {
    this.beanMenuFor.set(bean.config.uuid);
    let role: BeanRole | undefined;
    try {
      role = await this.beanMenu.pick(bean);
      if (role === 'SHARE_CHOICE') {
        await this.actOnBean(bean, role);
      }
    } finally {
      this.beanMenuFor.set(null);
    }
    if (role !== 'SHARE_CHOICE') {
      await this.actOnBean(bean, role);
    }
  }

  /** The row of `brew`: its method, when, its beans and a bean to choose anew. */
  private repeatView(
    brew: Brew,
    preparation: DeepReadonly<IPreparation>,
    row: { archived: readonly string[]; frozen: readonly string[] },
  ): RepeatRowView {
    // The short day as the lists of equipment write it.
    const when = repeatWhen(
      brew.config.unix_timestamp,
      {
        date: this.t('PREPARATION_LIST_DATE'),
        withYear: this.t('PREPARATION_LIST_DATE_YEAR'),
      },
      this.t,
      this.language(),
      moment(this.clock.today()),
    );
    const bean = this.brewMenu.nameOf(brew);
    const note = [
      ...row.archived.map((name) =>
        this.t('HOME_REPEAT_ARCHIVED', { bean: name }),
      ),
      ...row.frozen.map((name) => this.t('HOME_REPEAT_FROZEN', { bean: name })),
    ].join(', ');
    const picture = preparationPicture(preparation.type);
    const parts = [preparation.name, when.said, bean];
    if (note) {
      parts.push(note);
    }
    // The form leaves out an archived bean only; a frozen one it keeps.
    if (row.archived.length > 0) {
      parts.push(this.t('HOME_REPEAT_CHOOSE'));
    }
    return {
      key: brew.config.uuid,
      name: preparation.name,
      when: when.shown,
      bean,
      note,
      said: this.t('HOME_REPEAT_SAY', { row: parts.join(', ') }),
      icon: picture.icon,
      image: picture.image,
    };
  }
}

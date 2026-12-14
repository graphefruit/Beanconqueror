import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SettingsEditor } from '../../../app/settings/settings-editor';
import { Announcer } from '../../../services/a11y/announcer.service';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
  beanCardLabel,
  beanCardPatch,
  beanCardSource,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  CardGroup,
  CardLevel,
  cardLevelAllowed,
  CardLevelChange,
  cardLevelDown,
  cardLevelsBack,
  cardLevelSections,
  moveCardValue,
  setCardLevel,
} from '../../../stores/core/card-level-rules';
import { pluralKey } from '../../../stores/core/plural-key';
import {
  CARD_GROUP_CHOICES,
  CARD_GROUP_TITLES,
  CardLevelListComponent,
  CardLevelMove,
  CardLevelName,
} from '../../ui/card-level-list/card-level-list.component';
import {
  CardLevelSheetComponent,
  CardLevelSheetHost,
} from '../../ui/card-level-sheet/card-level-sheet.component';
import { openSheet } from '../../ui/sheet/open-sheet';

/** The group the values of a view go to with "All one level down". */
const BELOW: Readonly<Record<CardLevel, CardGroup>> = {
  compact: 'standard',
  standard: 'detailed',
  detailed: 'none',
};

/** Where a value with a fixed place stands on the card, said below its name. */
const PLACES: Readonly<Partial<Record<BeanCardKey, string>>> = {
  roaster: 'BEAN_CARD_LEVELS_FIXED_SUBLINE',
  country: 'BEAN_CARD_LEVELS_FIXED_SUBLINE',
  weight: 'BEAN_CARD_LEVELS_FIXED_BAR',
  rating: 'BEAN_CARD_LEVELS_FIXED',
  roastingDate: 'BEAN_CARD_LEVELS_FIXED',
};

/**
 * The values of the bean card in its views: the list of the views, the
 * sheet of a value and "All one level down" with "Undo". Only the name is
 * fixed on the card; roaster, country, rest, rating and age keep their
 * place but can change their view. Each change is stored in the settings
 * at once; nothing is written while the page only shows them.
 */
@Component({
  selector: 'app-bean-card-levels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, CardLevelListComponent],
  template: `
    <app-card-level-list
      idPrefix="bean-card-level-"
      [sections]="sections()"
      [names]="names()"
      [compactNote]="'BEAN_CARD_LEVELS_COMPACT_NOTE' | translate"
      (opened)="open($event)"
      (lowered)="lower($event)"
      (moved)="drag($event)"
    />
  `,
})
export class BeanCardLevelsComponent implements CardLevelSheetHost<BeanCardKey> {
  private readonly editor = inject(SettingsEditor);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly list = viewChild.required<
    CardLevelListComponent<BeanCardKey>
  >(CardLevelListComponent);

  private readonly source = computed(() => {
    const settings = this.editor.settings();
    return beanCardSource({
      bean_visible_list_view_parameters:
        settings.bean_visible_list_view_parameters,
      bean_manage_parameters: settings.bean_manage_parameters,
      bean_card_view: settings.bean_card_view,
    });
  });
  public readonly sections = computed(() => cardLevelSections(this.source()));
  public readonly names = computed(() => {
    this.language();
    return new Map<BeanCardKey, CardLevelName>(
      BEAN_CARD_KEYS.map((key) => {
        const place = PLACES[key];
        return [
          key,
          {
            name: this.t(beanCardLabel(key)),
            ...(place ? { hint: this.t(place) } : {}),
          },
        ];
      }),
    );
  });

  public allowed(key: BeanCardKey, to: CardGroup): boolean {
    return cardLevelAllowed(this.source(), key, to);
  }

  /** From the sheet: the value goes to `to`, said with its new place. */
  public async choose(key: BeanCardKey, to: CardGroup): Promise<void> {
    const change = setCardLevel(this.source(), key, to);
    if (change && (await this.write(change))) {
      this.announcer.announce(
        this.t('CARD_LEVEL_CHOSEN', {
          name: this.names().get(key)?.name ?? key,
          choice: this.t(CARD_GROUP_CHOICES[to]),
        }),
      );
    }
  }

  /** From the sheet: "Up" and "Down", which say the new place themselves. */
  public async move(key: BeanCardKey, by: number): Promise<void> {
    const change = moveCardValue(this.source(), key, by);
    if (change) {
      await this.write(change);
    }
  }

  protected drag({ key, by }: CardLevelMove<BeanCardKey>): void {
    void this.move(key, by);
  }

  /**
   * "All one level down": every value of `level` goes one group down, the
   * focus to its heading, and a toast says how many and offers "Undo".
   */
  protected async lower(level: CardLevel): Promise<void> {
    const before = this.source();
    const moved =
      this.sections().find((section) => section.group === level)?.rows.length ??
      0;
    const change = cardLevelDown(before, level);
    this.list().focusHead(level);
    if (!change || !(await this.write(change))) {
      return;
    }
    const undo = await this.uiToast.showUndoToast(
      pluralKey('CARD_LEVEL_MOVED', moved, this.language()),
      {
        count: String(moved),
        level: this.t(CARD_GROUP_TITLES[BELOW[level]]),
      },
      { until: this.destroyRef },
    );
    if (!undo) {
      return;
    }
    const back = cardLevelsBack(this.source(), before);
    if (back && (await this.write(back))) {
      this.uiToast.announceUndone();
      this.list().focusHead(level);
    }
  }

  /** The sheet of a value: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(key: BeanCardKey): Promise<void> {
    await openSheet(this.modalController, {
      component: CardLevelSheetComponent,
      props: { host: this, key },
      tablet: this.tablet(),
      label: this.names().get(key)?.name,
    });
    // Back on the row of the value, wherever it went.
    afterNextRender(
      () =>
        this.host
          .querySelector<HTMLElement>(`#bean-card-level-${key} .open`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  private write(change: CardLevelChange<BeanCardKey>): Promise<boolean> {
    return this.editor.change(
      beanCardPatch(change, {
        ...this.editor.settings().bean_visible_list_view_parameters,
      }),
    );
  }
}

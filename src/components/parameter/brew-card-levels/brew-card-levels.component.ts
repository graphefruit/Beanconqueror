import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import { Announcer } from '../../../services/a11y/announcer.service';
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import {
  brewCardParamLabel,
  brewCardPatch,
  brewCardSections,
  BrewCardSets,
  brewCardSource,
  CardParam,
} from '../../../stores/brews/brew-card-rules';
import {
  CardGroup,
  CardLevel,
  cardLevelAllowed,
  cardLevelBelow,
  CardLevelChange,
  cardLevelDown,
  cardLevelsBack,
  moveCardValue,
  setCardLevel,
} from '../../../stores/core/card-level-rules';
import { pluralKey } from '../../../stores/core/plural-key';
import { jsonCopy } from '../../../stores/core/read-only';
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
import {
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

/** The sets of the brew card of a method or of the template. */
export function brewCardSetsOf(data: CustomParameters): BrewCardSets {
  return {
    manage_parameters: data.manage_parameters,
    visible_list_view_parameters: data.visible_list_view_parameters,
    card_view: data.card_view,
  };
}

/**
 * The values of the brew card of a method or of the template in its views
 * (tab "Card"): the list of the views, the sheet of a value and "All one
 * level down" with "Undo". The bean age by brew date is a value of the card
 * only and stands here alone. A method changes in place and reports each
 * change, so its dialog can say that it took own fields.
 */
@Component({
  selector: 'app-brew-card-levels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, CardLevelListComponent],
  template: `
    <p class="derived">{{ 'BREW_CARD_LEVELS_DERIVED' | translate }}</p>
    <app-card-level-list
      idPrefix="brew-card-level-"
      [sections]="sections()"
      [names]="names()"
      [compactNote]="'BREW_CARD_LEVELS_COMPACT_NOTE' | translate"
      (opened)="open($event)"
      (lowered)="lower($event)"
      (moved)="drag($event)"
    />
  `,
  styles: `
    .derived {
      margin: 0;
      padding: var(--bq-space-3) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-caption);
      color: var(--bq-text-secondary);
    }
  `,
})
export class BrewCardLevelsComponent implements CardLevelSheetHost<CardParam> {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly uiToast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly editor = new CustomParameterEditor();
  private readonly list = viewChild.required<CardLevelListComponent<CardParam>>(
    CardLevelListComponent,
  );

  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of a method made beside the list. */
  public readonly version = input(0);
  /** A view was changed; a method changes in place. */
  public readonly changed = output<void>();

  /** Counts the changes of a method, which keeps the same object. */
  private readonly changes = signal(0);
  private readonly espresso = computed(() => isBrewQuantityFixed(this.data()));
  /**
   * A copy: a method changes its sets in place, and "Undo" needs the views
   * of before the change.
   */
  private readonly sets = computed(() => {
    this.changes();
    this.version();
    return jsonCopy(brewCardSetsOf(this.data()));
  });
  private readonly source = computed(() =>
    brewCardSource(this.sets(), this.espresso()),
  );
  public readonly sections = computed(() =>
    brewCardSections(this.sets(), this.espresso()),
  );
  public readonly names = computed(() => {
    this.language();
    const espresso = this.espresso();
    return new Map<CardParam, CardLevelName>(
      this.sections()
        .flatMap((section) => section.rows)
        .map((row) => [
          row.key,
          row.key === 'bean_age_by_brew_date'
            ? {
                name: this.t('BEAN_AGE_BY_BREW_DATE'),
                hint: this.t('BREW_CARD_ONLY_BEAN_AGE'),
              }
            : { name: this.t(brewCardParamLabel(row.key, espresso)) },
        ]),
    );
  });

  public allowed(key: CardParam, to: CardGroup): boolean {
    return cardLevelAllowed(this.source(), key, to);
  }

  /** From the sheet: the value goes to `to`, said with its new place. */
  public async choose(key: CardParam, to: CardGroup): Promise<void> {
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
  public async move(key: CardParam, by: number): Promise<void> {
    const change = moveCardValue(this.source(), key, by);
    if (change) {
      await this.write(change);
    }
  }

  protected drag({ key, by }: CardLevelMove<CardParam>): void {
    void this.move(key, by);
  }

  /**
   * "All one level down": every shown value of `level` goes one group down,
   * the focus to its heading, and a toast says how many and offers "Undo".
   * A method that follows the template says instead that it took own
   * fields, whose "Undo" takes both back.
   */
  protected async lower(level: CardLevel): Promise<void> {
    const before = this.source();
    const moved =
      this.sections()
        .find((section) => section.group === level)
        ?.rows.filter((row) => row.inForm).length ?? 0;
    const change = cardLevelDown(before, level);
    const data = this.data();
    const adopting = data instanceof Preparation && !data.use_custom_parameters;
    this.list().focusHead(level);
    if (!change || !(await this.write(change)) || adopting) {
      return;
    }
    const undo = await this.uiToast.showUndoToast(
      pluralKey('CARD_LEVEL_MOVED', moved, this.language()),
      {
        count: String(moved),
        level: this.t(CARD_GROUP_TITLES[cardLevelBelow(level)]),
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
  protected async open(key: CardParam): Promise<void> {
    await openSheet(this.modalController, {
      component: CardLevelSheetComponent,
      props: { host: this, key },
      tablet: this.tablet(),
      label: this.names().get(key)?.name,
    });
    // Back on the row of the value, wherever it went, once it is shown.
    focusWhenShown(
      this.host.querySelector<HTMLElement>(`#brew-card-level-${key} .open`),
    );
  }

  /**
   * A method shows the change in its copy at once, so a next change made
   * before this one is stored builds on it. Not stored, the copy shows what
   * is stored again and nothing is reported.
   */
  private async write(change: CardLevelChange<CardParam>): Promise<boolean> {
    const writing = this.editor.changeCardView(
      this.data(),
      brewCardPatch(change),
    );
    this.changes.update((changes) => changes + 1);
    const stored = await writing;
    if (stored) {
      this.changed.emit();
    } else {
      this.changes.update((changes) => changes + 1);
    }
    return stored;
  }
}

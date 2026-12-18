import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  brewCardParamLabel,
  brewCardPatch,
  brewCardSource,
  CardParam,
} from '../../../stores/brews/brew-card-rules';
import {
  cardLevelActions,
  CardLevelMake,
} from '../../../stores/core/card-level-actions';
import { cardLevelSections } from '../../../stores/core/card-level-rules';
import { jsonCopy } from '../../../stores/core/read-only';
import {
  CardLevelListComponent,
  CardLevelName,
} from '../../ui/card-level-list/card-level-list.component';
import { CardLevelSheetComponent } from '../../ui/card-level-sheet/card-level-sheet.component';
import { openSheet } from '../../ui/sheet/open-sheet';
import {
  brewCardSetsOf,
  CustomParameterEditor,
  CustomParameters,
  isBrewQuantityFixed,
} from '../custom-parameter-editor';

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
      (movedAll)="actions.moveAll($event)"
      (moved)="actions.drag($event)"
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
export class BrewCardLevelsComponent {
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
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
  public readonly sections = computed(() => cardLevelSections(this.source()));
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

  /** What the list and the sheet do; the sheet takes them as its host. */
  public readonly actions = cardLevelActions<CardParam>({
    source: this.source,
    sections: this.sections,
    names: this.names,
    write: (make) => this.write(make),
    focusHead: (group) => this.list().focusHead(group),
    takesOwnFields: () => {
      const data = this.data();
      return data instanceof Preparation && !data.use_custom_parameters;
    },
  });

  /** The sheet of a value: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(key: CardParam): Promise<void> {
    await openSheet(this.modalController, {
      component: CardLevelSheetComponent,
      props: { host: this.actions, key },
      tablet: this.tablet(),
      label: this.names().get(key)?.name,
    });
    // Back on the row of the value, wherever it went, once it is shown.
    focusWhenShown(
      this.host.querySelector<HTMLElement>(`#brew-card-level-${key} .open`),
    );
  }

  /**
   * A method shows the change in its copy at once; not stored, the copy
   * shows what is stored again and nothing is reported.
   */
  private async write(make: CardLevelMake<CardParam>): Promise<boolean> {
    const espresso = this.espresso();
    const writing = this.editor.changeCardView(this.data(), (sets) => {
      // A copy: a method changes its sets in place, and "Undo" keeps the source.
      const change = make(brewCardSource(jsonCopy(sets), espresso));
      return change ? brewCardPatch(change, espresso) : undefined;
    });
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

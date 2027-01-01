import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  Signal,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { Preparation } from '../../../classes/preparation/preparation';
import {
  focusWhenShown,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  brewCardParamLabel,
  brewCardPatch,
  brewCardSource,
  CardParam,
} from '../../../stores/brews/brew-card-rules';
import { boxLabel } from '../../../stores/brews/brew-field-rules';
import {
  brewFieldInForm,
  switchedOn,
} from '../../../stores/brews/brew-field-summary-rules';
import {
  CardLevelActions,
  cardLevelActions,
  CardLevelMake,
} from '../../../stores/core/card-level-actions';
import {
  CardGroup,
  cardLevelSections,
} from '../../../stores/core/card-level-rules';
import { jsonCopy } from '../../../stores/core/read-only';
import { CardExtrasComponent } from '../../ui/card-extras/card-extras.component';
import {
  CardLevelListComponent,
  CardLevelName,
} from '../../ui/card-level-list/card-level-list.component';
import { CardLevelSheetComponent } from '../../ui/card-level-sheet/card-level-sheet.component';
import { openSheet } from '../../ui/sheet/open-sheet';
import { BrewCardPreviewComponent } from '../brew-card-preview/brew-card-preview.component';
import {
  brewCardSetsOf,
  CustomParameterEditor,
  CustomParameters,
} from '../custom-parameter-editor';
import { ShownChanges } from '../shown-changes';
import { isBrewQuantityFixed } from '../shown-style';

/** What changes the views of the brew card on a page of the fields. */
export interface BrewCardViews extends CardLevelActions<CardParam> {
  /** The sheet of a value: a sheet on a phone, a centred dialog on a tablet. */
  open(key: CardParam): Promise<void>;
}

/** The part of the page that changes them. */
interface BrewCardPart {
  readonly data: Signal<CustomParameters>;
  /** Changes with every change of the method made beside this part of the page. */
  readonly version: Signal<number>;
  readonly changes: ShownChanges;
  readonly editor: CustomParameterEditor;
  focusHead?(group: CardGroup): void;
}

/** Stores what `make` changes, worked out from the views as they are stored then. */
async function store(
  page: BrewCardPart,
  espresso: boolean,
  make: CardLevelMake<CardParam>,
): Promise<boolean> {
  const stored = await page.changes.show(
    page.editor.changeCardView(page.data(), (views) => {
      // A copy: a method changes its sets in place, and "Undo" keeps the source.
      const change = make(brewCardSource(jsonCopy(views), espresso));
      return change ? brewCardPatch(change, espresso) : undefined;
    }),
  );
  if (stored) {
    page.changes.changed();
  }
  return stored;
}

/**
 * The values of the brew card of a method or of the template in its views, and what the
 * list of the views and the sheet of a value do with them. In an injection context.
 */
export function brewCardViews(page: BrewCardPart): BrewCardViews {
  const modalController = inject(ModalController);
  const { tablet } = inject(TabletLayoutService);
  const t = appText();
  const language = appLanguage();
  const espresso = computed(() => isBrewQuantityFixed(page.data()));
  // A copy: a method changes its sets in place, and "Undo" needs the views of before.
  const sets = computed(() => {
    page.changes.count();
    page.version();
    return jsonCopy(brewCardSetsOf(page.data()));
  });
  const source = computed(() => brewCardSource(sets(), espresso()));
  const sections = computed(() => cardLevelSections(source()));
  const names = computed(() => {
    language();
    return new Map<CardParam, CardLevelName>(
      sections()
        .flatMap((section) => section.rows)
        .map(({ key }) => [
          key,
          {
            name: t(brewCardParamLabel(key, espresso())),
            ...(key === 'bean_age_by_brew_date'
              ? { hint: t('FIELDS_CARD_ONLY') }
              : {}),
          },
        ]),
    );
  });
  const actions = cardLevelActions<CardParam>({
    source,
    sections,
    names,
    write: (make) => store(page, espresso(), make),
    focusHead: (group) => page.focusHead?.(group),
    takesOwnFields: () => {
      const data = page.data();
      return data instanceof Preparation && !data.use_custom_parameters;
    },
  });
  return {
    ...actions,
    open: (key) =>
      page.changes.inSheet(async () => {
        await openSheet(modalController, {
          component: CardLevelSheetComponent,
          props: { host: actions, key },
          tablet: tablet(),
          label: names().get(key)?.name,
        });
      }),
  };
}

let nextId = 0;

/**
 * What the brew card of a method or of the template shows (tab "Card"): the card in a chosen
 * view, then its values in the views, with the sheet of a value and "All one level down" with
 * "Undo", and the note, which has a line of its own on the open card. The bean age by brew
 * date is a value of the card only and stands here alone. A method changes in place and
 * reports each change, so its dialog can say that it took own fields.
 */
@Component({
  selector: 'app-brew-card-levels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BrewCardPreviewComponent,
    CardExtrasComponent,
    CardLevelListComponent,
  ],
  template: `
    <app-brew-card-preview
      [data]="data()"
      [version]="version() + changes.count()"
    />
    <app-card-level-list
      [idPrefix]="idPrefix"
      [sections]="views.sections()"
      [names]="views.names()"
      (opened)="open($event)"
      (movedAll)="views.moveAll($event)"
      (moved)="views.drag($event)"
    />
    <p class="derived">{{ 'BREW_CARD_LEVELS_DERIVED' | translate }}</p>
    <app-card-extras
      [heading]="'FIELDS_CARD_BELOW' | translate"
      [rows]="extras()"
      (switched)="showNote($event.on)"
    />
  `,
  styles: `
    .derived {
      margin: 0;
      padding: var(--bq-space-3) var(--bq-gutter) 0;
      font-size: var(--bq-type-caption);
      line-height: var(--bq-leading-body);
      color: var(--bq-text-secondary);
    }
  `,
})
export class BrewCardLevelsComponent {
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** The views of the template open over those of a method, so both lists are on the page. */
  protected readonly idPrefix = `brew-card-levels-${nextId++}-`;
  private readonly t = appText();
  private readonly editor = new CustomParameterEditor();
  private readonly list = viewChild.required<CardLevelListComponent<CardParam>>(
    CardLevelListComponent,
  );

  public readonly data = input.required<CustomParameters>();
  /** Changes with every change of a method made beside the list. */
  public readonly version = input(0);
  /** A view was changed; a method changes in place. */
  public readonly changed = output<void>();

  protected readonly changes = new ShownChanges(() => this.changed.emit());
  /** What the list and the sheet do; the sheet takes them as its host. */
  public readonly views = brewCardViews({
    data: this.data,
    version: this.version,
    changes: this.changes,
    editor: this.editor,
    focusHead: (group) => this.list().focusHead(group),
  });
  protected readonly extras = computed(() => {
    this.changes.count();
    this.version();
    const data = this.data();
    return [
      {
        key: 'note' as const,
        name: this.t(boxLabel('note')),
        on: switchedOn(data.visible_list_view_parameters, 'note'),
        offForm: !brewFieldInForm(data, 'note', false),
      },
    ];
  });

  protected async open(key: CardParam): Promise<void> {
    await this.views.open(key);
    // Back on the row of the value, wherever it went, once it is shown.
    focusWhenShown(
      this.host.querySelector<HTMLElement>(`#${this.idPrefix}${key} .open`),
    );
  }

  /** The card above, which shows the note too, gets longer or shorter. */
  protected async showNote(on: boolean): Promise<void> {
    keepInPlace(this.host.querySelector('[data-extra=note]'));
    await this.changes.show(
      this.editor.toggle(
        this.data(),
        'visible_list_view_parameters',
        'note',
        on,
      ),
    );
    this.changes.changed();
  }
}

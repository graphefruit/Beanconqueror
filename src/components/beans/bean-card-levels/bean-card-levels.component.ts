import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  viewChild,
} from '@angular/core';

import { ModalController } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { SettingsEditor } from '../../../app/settings/settings-editor';
import { CardLevelName } from '../../../interfaces/parameter/iCardLevel';
import {
  focusWhenShown,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
  beanCardLabel,
  beanCardPatch,
  beanCardSource,
  beanFieldPatch,
} from '../../../stores/beans/bean-field-rows-rules';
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
import {
  CardExtra,
  CardExtrasComponent,
} from '../../ui/card-extras/card-extras.component';
import { CardLevelListComponent } from '../../ui/card-level-list/card-level-list.component';
import { CardLevelSheetComponent } from '../../ui/card-level-sheet/card-level-sheet.component';
import { openSheet } from '../../ui/sheet/open-sheet';
import { BeanCardPreviewComponent } from '../bean-card-preview/bean-card-preview.component';

/** Where a value with a fixed place stands on the card, said below its name. */
const PLACES: Readonly<Partial<Record<BeanCardKey, string>>> = {
  roaster: 'BEAN_CARD_LEVELS_FIXED_SUBLINE',
  country: 'BEAN_CARD_LEVELS_FIXED',
  weight: 'BEAN_CARD_LEVELS_FIXED_BAR',
  rating: 'BEAN_CARD_LEVELS_FIXED',
  roastingDate: 'BEAN_CARD_LEVELS_FIXED',
};

/** What changes the views of the bean card on the page of its fields. */
export interface BeanCardViews extends CardLevelActions<BeanCardKey> {
  /** The sheet of a value: a sheet on a phone, a centred dialog on a tablet. */
  open(key: BeanCardKey): Promise<void>;
}

/**
 * The change `make` gives is worked out again from the settings as they
 * are when they are stored, so it builds on every change before it. The
 * stored settings are copied first: they change in place once the patch
 * is written, and "Undo" keeps the views of before. Resolves whether
 * something was stored.
 */
async function store(
  editor: SettingsEditor,
  make: CardLevelMake<BeanCardKey>,
): Promise<boolean> {
  if (!make(beanCardSource(editor.settings()))) {
    return false;
  }
  // A change that comes to nothing on the stored settings counts as not stored.
  let empty = false;
  const stored = await editor.change((settings) => {
    const copy = jsonCopy({
      bean_visible_list_view_parameters:
        settings.bean_visible_list_view_parameters,
      bean_manage_parameters: settings.bean_manage_parameters,
      bean_card_view: settings.bean_card_view,
    });
    const change = make(beanCardSource(copy));
    empty = !change;
    return change
      ? beanCardPatch(change, { ...copy.bean_visible_list_view_parameters })
      : {};
  });
  return stored && !empty;
}

/**
 * The values of the bean card in its views, and what the list of the views and the sheet of a
 * value do with them. Each change is stored in the settings at once. In an injection context.
 */
export function beanCardViews(
  focusHead: (group: CardGroup) => void = () => undefined,
): BeanCardViews {
  const editor = inject(SettingsEditor);
  const modalController = inject(ModalController);
  const { tablet } = inject(TabletLayoutService);
  const t = appText();
  const language = appLanguage();
  // Each a part of the settings, so a change elsewhere in them leaves the
  // views as they are.
  const onCard = computed(
    () => editor.settings().bean_visible_list_view_parameters,
  );
  const inForm = computed(() => editor.settings().bean_manage_parameters);
  const views = computed(() => editor.settings().bean_card_view);
  const source = computed(() =>
    beanCardSource({
      bean_visible_list_view_parameters: onCard(),
      bean_manage_parameters: inForm(),
      bean_card_view: views(),
    }),
  );
  const sections = computed(() => cardLevelSections(source()));
  const names = computed(() => {
    language();
    return new Map<BeanCardKey, CardLevelName>(
      BEAN_CARD_KEYS.map((key) => {
        const place = PLACES[key];
        return [
          key,
          {
            name: t(beanCardLabel(key)),
            ...(place ? { hint: t(place) } : {}),
          },
        ];
      }),
    );
  });
  const actions = cardLevelActions<BeanCardKey>({
    source,
    sections,
    names,
    write: (make) => store(editor, make),
    focusHead,
  });
  return {
    ...actions,
    open: async (key) => {
      await openSheet(modalController, {
        component: CardLevelSheetComponent,
        props: { host: actions, key },
        tablet: tablet(),
        label: names().get(key)?.name,
      });
    },
  };
}

/** What the card shows besides its values, stored with the switches of these. */
type BeanCardExtra = 'attachments' | 'note';

/**
 * What the bean card shows (tab "Card"): the card in a chosen view, then its values in the
 * views, with the sheet of a value and "All one level down" with "Undo", and the photo and the
 * notes, which have a place of their own. Only the name is fixed on the card; roaster, country,
 * rest, rating and age keep their place but can change their view. Nothing is written while the
 * page only shows them.
 */
@Component({
  selector: 'app-bean-card-levels',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    BeanCardPreviewComponent,
    CardExtrasComponent,
    CardLevelListComponent,
  ],
  template: `
    <app-bean-card-preview />
    <app-card-level-list
      idPrefix="bean-card-level-"
      [sections]="views.sections()"
      [names]="views.names()"
      (opened)="open($event)"
      (movedAll)="views.moveAll($event)"
      (moved)="views.drag($event)"
    />
    <app-card-extras
      [heading]="'FIELDS_CARD_FIXED' | translate"
      [rows]="extras()"
      (switched)="switchExtra($event.key, $event.on)"
    />
  `,
})
export class BeanCardLevelsComponent {
  private readonly editor = inject(SettingsEditor);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly list = viewChild.required<
    CardLevelListComponent<BeanCardKey>
  >(CardLevelListComponent);

  /** What the list and the sheet do; the sheet takes them as its host. */
  public readonly views = beanCardViews((group) =>
    this.list().focusHead(group),
  );

  /** Each on as the card reads it, and shown also where the form has no such field. */
  protected readonly extras = computed(
    (): readonly CardExtra<BeanCardExtra>[] => {
      this.language();
      const { attachments, note } =
        this.editor.settings().bean_visible_list_view_parameters;
      return [
        {
          key: 'attachments',
          name: this.t('FIELDS_CARD_PHOTO'),
          on: attachments !== false,
          offForm: false,
        },
        {
          key: 'note',
          name: this.t('NOTES'),
          on: note === true,
          offForm: false,
        },
      ];
    },
  );

  protected async open(key: BeanCardKey): Promise<void> {
    await this.views.open(key);
    // Back on the row of the value, wherever it went, once it is shown.
    focusWhenShown(
      this.host.querySelector<HTMLElement>(`#bean-card-level-${key} .open`),
    );
  }

  /** The card above, which shows both, gets longer or shorter. */
  protected async switchExtra(key: BeanCardExtra, on: boolean): Promise<void> {
    keepInPlace(this.host.querySelector(`[data-extra=${key}]`));
    await this.editor.change(
      beanFieldPatch(
        'bean_visible_list_view_parameters',
        key,
        on,
        this.editor.settings().bean_visible_list_view_parameters,
      ),
    );
  }
}

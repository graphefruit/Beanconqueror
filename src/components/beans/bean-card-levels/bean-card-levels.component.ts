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
import { focusWhenShown } from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
  beanCardLabel,
  beanCardPatch,
  beanCardSource,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  cardLevelActions,
  CardLevelMake,
} from '../../../stores/core/card-level-actions';
import { cardLevelSections } from '../../../stores/core/card-level-rules';
import { jsonCopy } from '../../../stores/core/read-only';
import { CardLevelListComponent } from '../../ui/card-level-list/card-level-list.component';
import { CardLevelSheetComponent } from '../../ui/card-level-sheet/card-level-sheet.component';
import { openSheet } from '../../ui/sheet/open-sheet';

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
      (movedAll)="actions.moveAll($event)"
      (moved)="actions.drag($event)"
    />
  `,
})
export class BeanCardLevelsComponent {
  private readonly editor = inject(SettingsEditor);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly list = viewChild.required<
    CardLevelListComponent<BeanCardKey>
  >(CardLevelListComponent);

  // Each a part of the settings, so a change elsewhere in them leaves the
  // views as they are.
  private readonly onCard = computed(
    () => this.editor.settings().bean_visible_list_view_parameters,
  );
  private readonly inForm = computed(
    () => this.editor.settings().bean_manage_parameters,
  );
  private readonly views = computed(
    () => this.editor.settings().bean_card_view,
  );
  private readonly source = computed(() =>
    beanCardSource({
      bean_visible_list_view_parameters: this.onCard(),
      bean_manage_parameters: this.inForm(),
      bean_card_view: this.views(),
    }),
  );
  private readonly sections = computed(() => cardLevelSections(this.source()));
  private readonly names = computed(() => {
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

  /** What the list and the sheet do; the sheet takes them as its host. */
  public readonly actions = cardLevelActions<BeanCardKey>({
    source: this.source,
    sections: this.sections,
    names: this.names,
    write: (make) => this.write(make),
    focusHead: (group) => this.list().focusHead(group),
  });

  /** The sheet of a value: a sheet on a phone, a centred dialog on a tablet. */
  protected async open(key: BeanCardKey): Promise<void> {
    await openSheet(this.modalController, {
      component: CardLevelSheetComponent,
      props: { host: this.actions, key },
      tablet: this.tablet(),
      label: this.names().get(key)?.name,
    });
    // Back on the row of the value, wherever it went, once it is shown.
    focusWhenShown(
      this.host.querySelector<HTMLElement>(`#bean-card-level-${key} .open`),
    );
  }

  /**
   * The change `make` gives is worked out again from the settings as they
   * are when they are stored, so it builds on every change before it. The
   * stored settings are copied first: they change in place once the patch
   * is written, and "Undo" keeps the views of before. Resolves whether
   * something was stored.
   */
  private async write(make: CardLevelMake<BeanCardKey>): Promise<boolean> {
    if (!make(this.source())) {
      return false;
    }
    // A change that comes to nothing on the stored settings counts as not stored.
    let empty = false;
    const stored = await this.editor.change((settings) => {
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
}

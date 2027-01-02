import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';

import { IonIcon, IonSearchbar, ModalController } from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { SettingsEditor } from '../../../app/settings/settings-editor';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { CardGroup } from '../../../interfaces/parameter/iCardLevel';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { Announcer } from '../../../services/a11y/announcer.service';
import {
  focusWhenShown,
  keepInPlace,
} from '../../../services/a11y/focus-when-shown';
import { appLanguage, appText } from '../../../services/i18n/app-language';
import { TabletLayoutService } from '../../../services/tabletLayout/tablet-layout.service';
import { UIToast } from '../../../services/uiToast';
import {
  BEAN_CARD_KEYS,
  BeanCardKey,
  beanCardSource,
  BeanFieldKey,
  beanFieldPatch,
} from '../../../stores/beans/bean-field-rows-rules';
import {
  beanFieldCount,
  BeanFieldPlace,
  BeanFieldRow,
  beanFieldRow,
  BeanFieldSection,
  beanFieldSections,
  beanFieldsFound,
} from '../../../stores/beans/bean-field-section-rules';
import { cardGroups } from '../../../stores/core/card-level-rules';
import { pluralKey } from '../../../stores/core/plural-key';
import { openSheet } from '../../ui/sheet/open-sheet';
import {
  ToggleListComponent,
  ToggleListRow,
} from '../../ui/toggle-list/toggle-list.component';
import { beanCardViews } from '../bean-card-levels/bean-card-levels.component';
import {
  BeanFieldSheetComponent,
  BeanFieldSheetHost,
  ON_CARD_ROLE,
} from '../bean-field-sheet/bean-field-sheet.component';

/** The heading of each place, as the form of a bean has it. */
const HEADS: Readonly<
  Record<BeanFieldPlace, { readonly title: string; readonly icon?: string }>
> = {
  bean: {
    title: 'BEAN_FORM_SECTION_BEAN',
    icon: 'beanconqueror-nodo-coffee-bean',
  },
  roast: { title: 'BEAN_PAGE_ROAST', icon: 'beanconqueror-nodo-flame' },
  origin: {
    title: 'BEAN_FORM_GROUP_ORIGIN',
    icon: 'beanconqueror-nodo-sack',
  },
  tasting: { title: 'BEAN_PAGE_TASTING', icon: 'beanconqueror-nodo-coffee' },
  more: { title: 'FIELDS_BEAN_MORE' },
};

/** What a row says where its name does not say it all. */
function rowSaid({ key, on }: BeanFieldRow): string | undefined {
  switch (key) {
    case 'bean_information':
      return 'FIELDS_BEAN_ROW_ORIGIN_SCREEN_READER';
    case 'openDate':
      return on
        ? 'FIELDS_BEAN_ROW_OPEN_DATE_ON_SCREEN_READER'
        : 'FIELDS_BEAN_ROW_OPEN_DATE_OFF_SCREEN_READER';
    default:
      return undefined;
  }
}

let nextId = 0;

/**
 * The fields of a bean in the sections of its form, and last those that wait in its "More
 * fields": whether each is in the form, and a tap on its name opens its sheet. A field that is
 * switched stays where it is until the page or the tab opens again; where it is now in the form
 * is said. A search above shows the fields it finds.
 */
@Component({
  selector: 'app-bean-field-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    TranslatePipe,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
    ToggleListComponent,
  ],
  templateUrl: './bean-field-list.component.html',
  styleUrl: './bean-field-list.component.scss',
})
export class BeanFieldListComponent implements BeanFieldSheetHost {
  private readonly editor = inject(SettingsEditor);
  private readonly modalController = inject(ModalController);
  private readonly tablet = inject(TabletLayoutService).tablet;
  private readonly toast = inject(UIToast);
  private readonly announcer = inject(Announcer);
  private readonly injector = inject(Injector);
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly card = beanCardViews();

  /** Changes each time the page is opened. */
  public readonly opening = input(0);

  /** The page opened from the list of the beans may be there as well. */
  protected readonly idPrefix = `bean-fields-${nextId++}-`;

  private readonly set = computed(
    () => this.editor.settings().bean_manage_parameters,
  );
  /** Where each field stood that was switched since the page was opened. */
  private readonly kept = linkedSignal<
    number,
    ReadonlyMap<BeanFieldKey, BeanFieldPlace>
  >({ source: this.opening, computation: () => new Map() });
  private readonly sections = computed(() =>
    beanFieldSections(this.set(), this.kept()),
  );
  private readonly levels = computed(() =>
    cardGroups(beanCardSource(this.editor.settings())),
  );

  protected readonly query = signal('');
  private readonly searched = computed(() => this.query().trim());
  private readonly found = computed(() =>
    beanFieldsFound(this.sections(), this.searched(), this.t),
  );
  protected readonly noHits = computed(() =>
    this.t('FIELDS_NO_HITS', { query: this.searched() }),
  );
  /** "24 fields in the form". */
  protected readonly count = computed(() =>
    this.counted('FIELDS_BEAN_IN_FORM', beanFieldCount(this.set())),
  );
  protected readonly shown = computed(() =>
    this.found().map((section) => ({
      place: section.place,
      headId: `${this.idPrefix}${section.place}-head`,
      icon: HEADS[section.place].icon,
      title: this.t(HEADS[section.place].title),
      count: section.count,
      say: this.headSaid(section),
      rows: section.rows.map((row) => this.shownRow(row)),
    })),
  );

  private readonly list =
    viewChild.required<ElementRef<HTMLElement>>('sections');
  /**
   * As high as before the values of the variety went, or the page would end above the switch
   * that took them away and move it.
   */
  protected readonly height = linkedSignal<number, number | null>({
    source: this.opening,
    computation: () => null,
  });

  public constructor() {
    const translate = inject(TranslateService);
    announceHits(
      () => this.query(),
      () => {
        if (this.searched() === '') {
          return undefined;
        }
        const hits = this.found().reduce(
          (sum, { rows }) => sum + rows.length,
          0,
        );
        return hits === 0 ? this.noHits() : hitsText(translate, hits);
      },
    );
  }

  public field(key: BeanFieldKey): BeanFieldRow {
    return beanFieldRow(this.set(), key);
  }

  public level(key: BeanFieldKey): CardGroup | undefined {
    return (BEAN_CARD_KEYS as readonly string[]).includes(key)
      ? this.levels().get(key as BeanCardKey)
      : undefined;
  }

  public async switchInForm(key: BeanFieldKey, on: boolean): Promise<void> {
    const text = await this.change(key, on);
    if (text) {
      this.announcer.announce(text);
    }
  }

  protected async switchRow(key: string, on: boolean): Promise<void> {
    const text = await this.change(key as BeanFieldKey, on);
    if (text) {
      void this.toast.showInfoToast(text, false);
    }
  }

  protected search(query: string): void {
    this.height.set(null);
    this.query.set(query);
  }

  /** The sheet of a field. It can lead on to the sheet of its value on the card. */
  protected async open(key: string): Promise<void> {
    const { role } = await openSheet(this.modalController, {
      component: BeanFieldSheetComponent,
      props: { list: this, key },
      tablet: this.tablet(),
      focus: 'title',
    });
    if (role === ON_CARD_ROLE) {
      await this.card.open(key as BeanCardKey);
    }
    afterNextRender(
      () =>
        focusWhenShown(
          this.host.querySelector<HTMLElement>(`#${this.idPrefix}${key} .open`),
        ),
      { injector: this.injector },
    );
  }

  /** Resolves where the field is now in the form; '' where it was not stored. */
  private async change(key: BeanFieldKey, on: boolean): Promise<string> {
    const place = this.sections().find(({ rows }) =>
      rows.some((row) => row.key === key),
    )?.place;
    if (place) {
      this.kept.update((kept) => new Map(kept).set(key, place));
    }
    if (key === 'bean_information' && !on) {
      this.height.set(this.list().nativeElement.offsetHeight);
    }
    keepInPlace(this.host.querySelector(`#${this.idPrefix}${key}`));
    const stored = await this.editor.change(
      beanFieldPatch('bean_manage_parameters', key, on, this.set()),
    );
    return stored
      ? this.t(on ? 'FIELDS_BEAN_NOW_IN' : 'FIELDS_BEAN_NOW_MORE', {
          name: this.t(this.field(key).label),
        })
      : '';
  }

  private shownRow(row: BeanFieldRow): ToggleListRow {
    const name = this.t(row.label);
    const hints = this.hintsOf(row.key);
    const said = rowSaid(row);
    return {
      key: row.key,
      name,
      ...hints,
      say: said ? this.t(said, { fieldName: name }) : name,
      on: row.on,
      ...(row.fixed ? { state: this.t(row.fixed) } : {}),
      grey: !row.on,
    };
  }

  /** What a field brings along, where its name does not say it. */
  private hintsOf(key: BeanFieldKey): Pick<ToggleListRow, 'hint' | 'hintOff'> {
    switch (key) {
      case 'bean_information':
        return { hint: this.t('FIELDS_BEAN_ORIGIN_HINT') };
      case 'openDate':
        return {
          hint: this.t('FIELDS_OPEN_DATE_ON'),
          hintOff: this.t('FIELDS_OPEN_DATE_OFF'),
        };
      default:
        return {};
    }
  }

  private headSaid({ place, count }: BeanFieldSection): string {
    const key =
      this.searched() !== ''
        ? 'FIELDS_BEAN_SECTION_FOUND_SCREEN_READER'
        : place === 'more'
          ? 'FIELDS_BEAN_MORE_COUNT_SCREEN_READER'
          : 'FIELDS_BEAN_SECTION_COUNT_SCREEN_READER';
    return this.counted(key, count, {
      sectionName: this.t(HEADS[place].title),
    });
  }

  private counted(
    key: string,
    count: number,
    params: Readonly<Record<string, string>> = {},
  ): string {
    return this.t(pluralKey(key, count, this.language()), {
      count,
      ...params,
    });
  }
}

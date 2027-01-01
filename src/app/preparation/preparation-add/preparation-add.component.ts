import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  forwardRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { BarTitleComponent } from '../../../components/list-head/bar-title.component';
import { ListHeadComponent } from '../../../components/list-head/list-head.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import { EmptyStateComponent } from '../../../components/ui/empty-state/empty-state.component';
import {
  FilterStripComponent,
  FilterStripOption,
} from '../../../components/ui/filter-strip/filter-strip.component';
import {
  TypeGridComponent,
  TypeGridGroup,
} from '../../../components/ui/type-grid/type-grid.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { PREPARATION_STYLE_TYPE } from '../../../enums/preparations/preparationStyleTypes';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { environment } from '../../../environments/environment';
import { announceHits, hitsText } from '../../../services/a11y/announce-hits';
import { focusAfterRender } from '../../../services/a11y/focus-when-shown';
import { appLanguage } from '../../../services/i18n/app-language';
import { UIAnalytics } from '../../../services/uiAnalytics';
import { countKey } from '../../../stores/core/count-key';
import { styleKey } from '../../../stores/preparations/preparation-list-rules';
import { preparationPicture } from '../../../stores/preparations/preparation-rules';
import {
  machineLink,
  typeGroups,
  typeNameKey,
  typesMatching,
  type TypeGroup,
} from '../../../stores/preparations/preparation-type-rules';
import { PreparationFormComponent } from '../preparation-edit/preparation-form.component';

/** Where the long German names of types break, as they are wider than a tile. */
const JOINTS =
  /(Hebel|Filter)(?=maschine)|Espresso(?=kocher)|Mocca(?=master)|Schwanen(?=hals)/g;

/**
 * "Choose type" of a new method: the types as a grid of pictures in their groups, with
 * a search, which also finds the name of a group, and a strip to see one group; a type opens the form of a new method of it in the same dialog.
 * With `current` it is "Change type" of the form: the chosen type closes it
 * with that type (role `choose`).
 */
@Component({
  selector: 'app-preparation-add',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    BarTitleComponent,
    EmptyStateComponent,
    FilterStripComponent,
    HeaderComponent,
    ListHeadComponent,
    TypeGridComponent,
    // The form opens this grid to change its type.
    forwardRef(() => PreparationFormComponent),
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
  ],
  templateUrl: './preparation-add.component.html',
  styleUrl: './preparation-add.component.scss',
})
export class PreparationAddComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly language = appLanguage();
  private readonly injector = inject(Injector);
  private readonly host =
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly listHead = viewChild(ListHeadComponent);

  public static readonly COMPONENT_ID = 'preparation-add';

  public readonly hide_toast_message = input(false);
  /** Change type: the type of the method; unset when adding one. */
  public readonly current = input<PREPARATION_TYPES | undefined>(undefined);
  /** Change type: the name of the method, for the sentence above the grid. */
  public readonly methodName = input('');

  protected readonly chosenType = signal<PREPARATION_TYPES | undefined>(
    undefined,
  );
  protected readonly query = signal('');
  /** The group shown alone; undefined for all. */
  protected readonly style = signal<PREPARATION_STYLE_TYPE | undefined>(
    undefined,
  );
  /** The method in the sentence above the grid, by its type while it has no name. */
  protected readonly introName = computed(() => {
    const current = this.current();
    return current && (this.methodName().trim() || this.nameOf(current));
  });

  private readonly nameOf = (type: PREPARATION_TYPES): string =>
    this.translate.instant(typeNameKey(type)) as string;
  private readonly styleName = (style: PREPARATION_STYLE_TYPE): string =>
    this.translate.instant(styleKey(style)) as string;

  private readonly offered = typeGroups(environment.FEATURES_ACTIVE);
  /** What the search finds, in all groups. */
  private readonly found = computed(() => {
    this.language();
    return typesMatching(
      this.offered,
      this.query(),
      this.nameOf,
      this.styleName,
    );
  });

  protected readonly styles = computed<FilterStripOption[]>(() =>
    this.offered.map(({ group }) => ({
      value: group,
      label: this.styleName(group),
      count:
        this.found().find((found) => found.group === group)?.types.length ?? 0,
    })),
  );

  protected readonly groups = computed<TypeGridGroup[]>(() =>
    this.found()
      .filter(({ group }) => group === (this.style() ?? group))
      .map(({ group, types }) => ({
        title: this.styleName(group),
        said: this.groupSaid(group, types.length),
        tiles: types.map((type) => {
          const link = machineLink(type);
          return {
            value: type,
            name: this.nameOf(type).replace(JOINTS, '$&\u00ad'),
            sub: link
              ? (this.translate.instant(
                  `PREPARATION_FORM_LINK_${link.toUpperCase()}`,
                ) as string)
              : undefined,
            ...preparationPicture(type),
          };
        }),
      })),
  );

  /** What to say, and to offer, where the search finds nothing in the group shown. */
  protected readonly none = computed(() => {
    if (this.groups().length > 0) {
      return undefined;
    }
    const style = this.style();
    const query = this.query().trim();
    return style && this.found().length > 0
      ? {
          text: this.translate.instant('PREPARATION_TYPE_NONE_IN', {
            query,
            group: this.styleName(style),
          }) as string,
          action: 'PREPARATION_TYPE_SEARCH_ALL',
        }
      : {
          text: this.translate.instant('PREPARATION_TYPE_NONE', {
            query,
          }) as string,
          action: 'LIST_SEARCH_RESET',
        };
  });

  /** "Pour-over, 21 types". */
  private groupSaid(group: TypeGroup['group'], count: number): string {
    const text = countKey(
      'PREPARATION_TYPE_GROUP_SCREEN_READER',
      count,
      this.language(),
    );
    return this.translate.instant(text.key, {
      ...text.params,
      groupName: this.styleName(group),
    }) as string;
  }

  public constructor() {
    addIcons({ chevronBackOutline, closeOutline });
    // That nothing is found is said by the empty state; once a type is chosen the form
    // is open, and its grid is gone.
    announceHits(this.query, () =>
      this.chosenType() || this.query().trim() === '' || this.none()
        ? undefined
        : hitsText(
            this.translate,
            this.groups().reduce((sum, group) => sum + group.tiles.length, 0),
          ),
    );
  }

  /** Shows one group from its start, also where the page was scrolled further down. */
  protected filterBy(style: string): void {
    this.style.set((style || undefined) as PREPARATION_STYLE_TYPE | undefined);
    afterNextRender(
      () => {
        const grid = this.host.querySelector('app-type-grid');
        const strip = this.host.querySelector('app-filter-strip');
        if (
          grid &&
          strip &&
          grid.getBoundingClientRect().top <
            strip.getBoundingClientRect().bottom
        ) {
          grid.scrollIntoView({ block: 'start' });
        }
      },
      { injector: this.injector },
    );
  }

  /** From no hit: on in all groups, or without the search. */
  protected searchOn(): void {
    if (this.found().length > 0) {
      this.style.set(undefined);
      focusAfterRender(this.injector, () =>
        this.host.querySelector<HTMLElement>('app-type-grid button'),
      );
    } else {
      this.query.set('');
      this.listHead()?.focusSearch();
    }
  }

  public ionViewWillEnter(): void {
    if (this.current() === undefined) {
      this.uiAnalytics.trackEvent(
        PREPARATION_TRACKING.TITLE,
        PREPARATION_TRACKING.ACTIONS.ADD,
      );
    }
  }

  protected choose(type: string): void {
    if (this.current() === undefined) {
      this.chosenType.set(type as PREPARATION_TYPES);
    } else {
      void this.hostModal?.dismiss(type, CHOSEN_ROLE);
    }
  }

  protected async close(): Promise<void> {
    await this.hostModal?.dismiss(undefined, 'closed');
  }
}

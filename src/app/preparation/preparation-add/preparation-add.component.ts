import {
  ChangeDetectionStrategy,
  Component,
  computed,
  forwardRef,
  inject,
  input,
  signal,
} from '@angular/core';

import {
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonModalToken,
  IonSearchbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronBackOutline, closeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import { CHOSEN_ROLE } from '../../../components/ui/choice-sheet/choice-sheet.component';
import {
  TypeGridComponent,
  TypeGridGroup,
} from '../../../components/ui/type-grid/type-grid.component';
import PREPARATION_TRACKING from '../../../data/tracking/preparationTracking';
import { SearchbarNameDirective } from '../../../directive/searchbar-name.directive';
import { PREPARATION_TYPES } from '../../../enums/preparations/preparationTypes';
import { environment } from '../../../environments/environment';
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

/**
 * "New method": the types as a grid of pictures in their groups, with a
 * search; a type opens the form of a new method of it in the same dialog.
 * With `current` it is "Change type" of the form: the chosen type closes it
 * with that type (role `choose`).
 */
@Component({
  selector: 'app-preparation-add',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    TypeGridComponent,
    // The form opens this grid to change its type.
    forwardRef(() => PreparationFormComponent),
    IonButton,
    IonContent,
    IonHeader,
    IonIcon,
    IonSearchbar,
    SearchbarNameDirective,
  ],
  templateUrl: './preparation-add.component.html',
  styleUrl: './preparation-add.component.scss',
})
export class PreparationAddComponent {
  private readonly hostModal = inject(IonModalToken, { optional: true });
  private readonly translate = inject(TranslateService);
  private readonly uiAnalytics = inject(UIAnalytics);
  private readonly language = appLanguage();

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

  private readonly nameOf = (type: PREPARATION_TYPES): string =>
    this.translate.instant(typeNameKey(type)) as string;

  protected readonly groups = computed<TypeGridGroup[]>(() =>
    typesMatching(
      typeGroups(environment.FEATURES_ACTIVE),
      this.query(),
      this.nameOf,
    ).map(({ group, types }) => ({
      title: this.translate.instant(styleKey(group)) as string,
      said: this.groupSaid(group, types.length),
      tiles: types.map((type) => {
        const link = machineLink(type);
        return {
          value: type,
          name: this.nameOf(type),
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

  /** "Pour-over, 21 types". */
  private groupSaid(group: TypeGroup['group'], count: number): string {
    const text = countKey(
      'PREPARATION_TYPE_GROUP_SCREEN_READER',
      count,
      this.language(),
    );
    return this.translate.instant(text.key, {
      ...text.params,
      groupName: this.translate.instant(styleKey(group)) as string,
    }) as string;
  }

  public constructor() {
    addIcons({ chevronBackOutline, closeOutline });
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

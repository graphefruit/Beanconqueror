import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';

import { IonItem, IonLabel, IonList } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { listOutline } from 'ionicons/icons';

import { TranslatePipe } from '@ngx-translate/core';

import { largeTextOfApp } from '../../components/ui/cell-grid/large-text';
import { GroupHeadComponent } from '../../components/ui/group-head/group-head.component';
import { ThumbComponent } from '../../components/ui/thumb/thumb.component';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { appLanguage, appText } from '../../services/i18n/app-language';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import {
  BEAN_FIELD_PAGES,
  beanCardSource,
  beanFieldRows,
} from '../../stores/beans/bean-field-rows-rules';
import { brewFieldSummary } from '../../stores/brews/brew-field-summary-rules';
import { BrewUsageStore } from '../../stores/brews/brew-usage.store';
import { standardFill } from '../../stores/core/card-level-rules';
import { listText } from '../../stores/core/list-text';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import {
  fieldsOverview,
  methodCardFill,
  methodFieldCounts,
  templateForLine,
} from '../../stores/preparations/fields-overview-rules';
import { preparationPicture } from '../../stores/preparations/preparation-rules';
import { typeNameKey } from '../../stores/preparations/preparation-type-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';

/**
 * The template first, then the methods that follow it and those with own fields, each with
 * what its form has and what a new brew takes over (`fields`, where the fields of a bean
 * follow), or with how full its card is (`views`). A row opens the fields at the tab of what
 * it says: a method in its dialog, the other pages in the stack of the tab the page is in.
 */
@Component({
  selector: 'app-fields-overview',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.bq-large]': 'large()' },
  imports: [
    TranslatePipe,
    GroupHeadComponent,
    ThumbComponent,
    IonList,
    IonItem,
    IonLabel,
  ],
  templateUrl: './fields-overview.component.html',
  styleUrl: './fields-overview.component.scss',
})
export class FieldsOverviewComponent {
  private readonly t = appText();
  private readonly language = appLanguage();
  private readonly preparations = inject(PreparationStore).entries;
  private readonly settings = inject(SettingsStore).settings;
  private readonly usage = inject(BrewUsageStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly large = largeTextOfApp();

  public readonly mode = input.required<'fields' | 'views'>();

  private readonly overview = computed(() =>
    fieldsOverview(this.preparations(), this.language()),
  );

  /** Its line, and what screen readers hear in its place where that says more. */
  protected readonly template = computed(() => {
    if (this.mode() === 'views') {
      return this.templateFor();
    }
    const { inForm, total, prefilled } = brewFieldSummary(
      undefined,
      this.settings(),
    );
    return {
      line: this.withPrefilled(
        this.t('PREPARATION_FORM_FIELDS_COUNT', { count: inForm, total }),
        prefilled.length,
        'FIELDS_COUNT_NONE_PREFILLED',
      ),
      all: undefined,
    };
  });

  protected readonly groups = computed(() => {
    const { following, own } = this.overview();
    return [
      {
        label: 'CARD_VIEWS_AS_TEMPLATE',
        say: 'FIELDS_OVERVIEW_GROUP_FOLLOWING_SCREEN_READER',
        methods: following,
      },
      {
        label: 'CARD_VIEWS_OWN',
        say: 'FIELDS_OVERVIEW_GROUP_OWN_SCREEN_READER',
        methods: own,
      },
    ]
      .filter(({ methods }) => methods.length > 0)
      .map(({ label, say, methods }) => ({
        label: this.t(label),
        say: this.counted(say, methods.length),
        rows: methods.map((preparation) => ({
          preparation,
          uuid: preparation.config.uuid,
          name:
            preparation.name.trim() || this.t(typeNameKey(preparation.type)),
          picture: preparationPicture(preparation.type),
          line:
            this.mode() === 'fields'
              ? this.fieldsLine(preparation)
              : this.cardLine(preparation),
        })),
      }));
  });

  protected readonly beans = computed(() => {
    const settings = this.settings();
    const { bean_manage_parameters, bean_visible_list_view_parameters } =
      BEAN_FIELD_PAGES;
    return [
      {
        page: bean_manage_parameters.path,
        title: bean_manage_parameters.title,
        line: this.counted(
          'FIELDS_BEANS_FORM_COUNT',
          beanFieldRows(settings.bean_manage_parameters).count,
        ),
      },
      {
        page: bean_visible_list_view_parameters.path,
        title: bean_visible_list_view_parameters.title,
        line: this.standard(standardFill(beanCardSource(settings))),
      },
    ];
  });

  public constructor() {
    addIcons({ listOutline });
  }

  protected go(page: string): void {
    void this.router.navigate([page], { relativeTo: this.route });
  }

  protected open(preparation: DeepReadonly<IPreparation>): void {
    void this.uiPreparationHelper.editCustomParameters(
      preparation,
      undefined,
      this.mode() === 'views' ? 'card' : 'form',
    );
  }

  /** "Applies to 3 methods"; screen readers hear every name. */
  private templateFor(): { line: string; all: string } {
    const names = this.overview().following.map((method) => method.name);
    const shown = templateForLine(names);
    const all =
      shown.kind === 'none'
        ? this.t('CARD_VIEWS_TEMPLATE_FOR_NONE')
        : this.t('CARD_VIEWS_TEMPLATE_FOR', {
            names: listText(names, this.language()),
          });
    const line =
      shown.kind === 'count'
        ? this.counted('CARD_VIEWS_TEMPLATE_FOR_COUNT', shown.count)
        : all;
    return { line, all };
  }

  /** "13 fields · 9 prefilled", "18 fields · 8 prefilled as in the template". */
  private fieldsLine(preparation: DeepReadonly<IPreparation>): string {
    const { inForm, prefilled, byTemplate } = methodFieldCounts(
      preparation,
      this.settings(),
    );
    const fields = this.counted('FIELDS_BEANS_FORM_COUNT', inForm);
    return byTemplate && prefilled > 0
      ? this.t('FIELDS_COUNT_PREFILLED_TEMPLATE', { fields, count: prefilled })
      : this.withPrefilled(fields, prefilled);
  }

  /** "Standard 5 of 6 · no brew yet". */
  private cardLine(preparation: DeepReadonly<IPreparation>): string {
    return [
      this.standard(methodCardFill(preparation, this.settings())),
      ...(this.usage.byPreparation().has(preparation.config.uuid)
        ? []
        : [this.t('CARD_VIEWS_NO_BREW')]),
    ].join(' · ');
  }

  private withPrefilled(fields: string, count: number, none?: string): string {
    if (count > 0) {
      return this.t('FIELDS_COUNT_PREFILLED', { fields, count });
    }
    return none ? this.t(none, { fields }) : fields;
  }

  private standard(fill: { count: number; max: number }): string {
    return this.t(
      fill.count > fill.max ? 'FIELDS_STANDARD_OVER' : 'FIELDS_STANDARD_OF',
      fill,
    );
  }

  private counted(key: string, count: number): string {
    return this.t(pluralKey(key, count, this.language()), { count });
  }
}

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonItem,
  IonLabel,
  IonList,
} from '@ionic/angular';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

import { HeaderComponent } from '../../components/header/header.component';
import { ThumbComponent } from '../../components/ui/thumb/thumb.component';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import {
  BEAN_FIELD_PAGES,
  beanFieldsCount,
  BeanFieldSetting,
} from '../../stores/beans/bean-field-rows-rules';
import { pluralKey } from '../../stores/core/plural-key';
import { DeepReadonly } from '../../stores/core/read-only';
import { fieldsOverview } from '../../stores/preparations/fields-overview-rules';
import { preparationPicture } from '../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SettingsStore } from '../../stores/settings/settings.store';
import { focusOnEnter } from '../settings/group/focus-on-enter';
import { SectionTitleComponent } from '../settings/group/section-title.component';

/**
 * Profile › Fields: the fields of every method, as its own or as the
 * template, the template, which every method without its own follows, and
 * the fields of a bean in its form and on its card. A method opens its
 * fields in the same dialog as from its page; the other pages open in the
 * stack of the tab the page is in. A way from the beans opens it at their
 * fields.
 */
@Component({
  selector: 'app-fields-page',
  templateUrl: './fields.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  imports: [
    TranslatePipe,
    HeaderComponent,
    SectionTitleComponent,
    ThumbComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonList,
    IonItem,
    IonLabel,
  ],
})
export class FieldsPage {
  private readonly translate = inject(TranslateService);
  private readonly preparationStore = inject(PreparationStore);
  private readonly uiPreparationHelper = inject(UIPreparationHelper);
  private readonly settings = inject(SettingsStore).settings;
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly language = toSignal(
    this.translate.onLangChange.pipe(map((change) => change.lang)),
    { initialValue: this.translate.getCurrentLang() ?? 'en' },
  );
  private readonly overview = computed(() =>
    fieldsOverview(this.preparationStore.entries(), this.language()),
  );
  /** Each method with its picture and "10 of 25 in the form" or "as the template". */
  protected readonly methods = computed(() => {
    this.language();
    return this.overview().methods.map(({ uuid, preparation, fields }) => ({
      uuid,
      preparation,
      picture: preparationPicture(preparation.type),
      state: fields
        ? this.t('PREPARATION_FORM_FIELDS_COUNT', {
            count: fields.inForm,
            total: fields.total,
          })
        : this.t('PREPARATION_DETAIL_FIELDS_TEMPLATE'),
    }));
  });
  /** "applies to AeroPress, Chemex". */
  protected readonly templateFor = computed(() => {
    this.language();
    const names = this.overview().templateFor;
    return names.length === 0
      ? this.t('FIELDS_TEMPLATE_FOR_NONE')
      : this.t('FIELDS_TEMPLATE_FOR', { names: names.join(', ') });
  });

  /** "In the form · 9 fields", "On the card · 6 values". */
  protected readonly beans = computed(() =>
    (Object.keys(BEAN_FIELD_PAGES) as BeanFieldSetting[]).map((setting) => ({
      page: BEAN_FIELD_PAGES[setting].path,
      title: BEAN_FIELD_PAGES[setting].title,
      state: this.count(setting),
    })),
  );

  private readonly focusTarget = focusOnEnter();

  public ionViewDidEnter(): Promise<void> {
    return this.focusTarget();
  }

  protected go(page: string): void {
    void this.router.navigate([page], { relativeTo: this.route });
  }

  protected open(preparation: DeepReadonly<IPreparation>): void {
    void this.uiPreparationHelper.editCustomParameters(preparation);
  }

  private count(setting: BeanFieldSetting): string {
    const count = beanFieldsCount(setting, this.settings()[setting]);
    return this.t(
      pluralKey(BEAN_FIELD_PAGES[setting].count, count, this.language()),
      { count },
    );
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}

export default FieldsPage;

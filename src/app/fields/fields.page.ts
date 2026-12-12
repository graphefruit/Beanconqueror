import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';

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
import { RowLinkDirective } from '../../directive/row-link.directive';
import { IPreparation } from '../../interfaces/preparation/iPreparation';
import { UIPreparationHelper } from '../../services/uiPreparationHelper';
import { DeepReadonly } from '../../stores/core/read-only';
import { fieldsOverview } from '../../stores/preparations/fields-overview-rules';
import { preparationIcon } from '../../stores/preparations/preparation-rules';
import { PreparationStore } from '../../stores/preparations/preparation.store';
import { SectionTitleComponent } from '../settings/group/section-title.component';

/**
 * Profile › Fields: the fields of every method, as its own or as the
 * template, and the template, which every method without its own follows.
 * A method opens its fields in the same dialog as from its page.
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
    RowLinkDirective,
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
      icon: preparationIcon(preparation.type),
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

  protected open(preparation: DeepReadonly<IPreparation>): void {
    void this.uiPreparationHelper.editCustomParameters(preparation);
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}

export default FieldsPage;

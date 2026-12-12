import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonContent,
  IonHeader,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonSearchbar,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, chevronUpOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { provideSettingsEditor } from '../../components/parameter/custom-parameter-editor';
import {
  BeanFieldKey,
  beanFieldPatch,
  beanFieldRows,
  BeanFieldSetting,
} from '../../stores/beans/bean-field-rows-rules';
import { CARD_FIELD_MAX } from '../../stores/core/card-field-rules';
import { normalizeForSearch } from '../../stores/settings/settings-search';
import { SettingsEditor } from '../settings/settings-editor';

/** The words of a page: of the fields of the form, of the values of the card. */
const WORDS: Readonly<
  Record<BeanFieldSetting, { title: string; on: string; off: string }>
> = {
  bean_manage_parameters: {
    title: 'FIELDS_BEANS_FORM',
    on: 'FIELDS_BEANS_FORM',
    off: 'FIELDS_NOT_IN_FORM',
  },
  bean_visible_list_view_parameters: {
    title: 'FIELDS_BEANS_CARD',
    on: 'FIELDS_BEANS_CARD',
    off: 'FIELDS_NEVER_ON_CARD',
  },
};

/**
 * Fields › Beans: the fields of the bean form or the values of the bean
 * card (route data `setting`), those on first, those off collapsed below
 * with a search (V5 K4, VL-30). The card takes at most six values; once
 * full, the values off are locked and the page says why. Each switch is
 * stored at once; when that fails, the user is told and the stored value
 * shows again.
 */
@Component({
  selector: 'app-fields-beans-page',
  templateUrl: './fields-beans.page.html',
  styleUrl: './fields-beans.page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  providers: [provideSettingsEditor()],
  imports: [
    TranslatePipe,
    HeaderComponent,
    IonHeader,
    IonBackButton,
    IonContent,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonSearchbar,
  ],
})
export class FieldsBeansPage {
  private readonly editor = inject(SettingsEditor);
  private readonly translate = inject(TranslateService);
  private readonly setting = inject(ActivatedRoute).snapshot.data
    .setting as BeanFieldSetting;

  protected readonly words = WORDS[this.setting];
  protected readonly cardMax = CARD_FIELD_MAX;
  protected readonly card =
    this.setting === 'bean_visible_list_view_parameters';
  protected readonly open = signal(false);
  protected readonly query = signal('');

  private readonly set = computed(() => this.editor.settings()[this.setting]);
  protected readonly rows = computed(() =>
    beanFieldRows(this.setting, this.set()),
  );
  /** The fields off whose name holds every word of the search. */
  protected readonly off = computed(() => {
    const words = normalizeForSearch(this.query()).split(/\s+/).filter(Boolean);
    return this.rows().off.filter((row) => {
      const name = normalizeForSearch(
        this.translate.instant(row.label) as string,
      );
      return words.every((word) => name.includes(word));
    });
  });

  public constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline });
  }

  protected toggle(key: BeanFieldKey, on: boolean): void {
    void this.editor.change(beanFieldPatch(this.setting, key, on, this.set()));
  }
}

export default FieldsBeansPage;

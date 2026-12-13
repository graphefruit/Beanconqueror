import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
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
import { ItemButtonDirective } from '../../directive/item-button.directive';
import { Announcer } from '../../services/a11y/announcer.service';
import {
  BEAN_FIELD_PAGES,
  BeanFieldKey,
  beanFieldPatch,
  beanFieldRows,
  BeanFieldSetting,
  beanFieldsMatching,
} from '../../stores/beans/bean-field-rows-rules';
import { CARD_FIELD_MAX } from '../../stores/core/card-field-rules';
import { focusControl } from '../settings/group/focus-setting';
import { SettingsEditor } from '../settings/settings-editor';

/**
 * Fields › Beans: the fields of the bean form or the values of the bean
 * card (route data `setting`), those on first, those off collapsed below
 * with a search (V5 K4, VL-30). The card takes at most six values; once
 * full, the values off are locked and the page says why. Each switch is
 * stored at once; when that fails, the user is told and the stored value
 * shows again. A switched field moves to its new place; the focus moves
 * with it, or to "Never on the card" while that is collapsed or the field
 * is locked there, and the new place is said.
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
    ItemButtonDirective,
  ],
})
export class FieldsBeansPage {
  private readonly editor = inject(SettingsEditor);
  private readonly translate = inject(TranslateService);
  private readonly announcer = inject(Announcer);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly setting = inject(ActivatedRoute).snapshot.data
    .setting as BeanFieldSetting;

  protected readonly page = BEAN_FIELD_PAGES[this.setting];
  protected readonly cardMax = CARD_FIELD_MAX;
  protected readonly open = signal(false);
  protected readonly query = signal('');

  private readonly set = computed(() => this.editor.settings()[this.setting]);
  protected readonly rows = computed(() =>
    beanFieldRows(this.setting, this.set()),
  );
  protected readonly off = computed(() =>
    beanFieldsMatching(this.rows().off, this.query(), (label) => this.t(label)),
  );

  public constructor() {
    addIcons({ chevronDownOutline, chevronUpOutline });
  }

  protected toggle(key: BeanFieldKey, on: boolean): void {
    void this.editor.change(beanFieldPatch(this.setting, key, on, this.set()));
    const rows = this.rows();
    const row = [...rows.on, ...rows.off].find((each) => each.key === key);
    this.announcer.announce(
      this.t('FIELDS_MOVED', {
        name: row ? this.t(row.label) : key,
        head: this.t(on ? this.page.title : this.page.off),
        count: on ? rows.count : rows.off.length,
      }),
    );
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        // A value locked by a full card takes no focus.
        const target =
          (row?.locked
            ? null
            : root.querySelector<HTMLElement>(`#bean-field-${key}`)) ??
          root.querySelector<HTMLElement>('#bean-fields-off-head');
        if (target) {
          void focusControl(target);
        }
      },
      { injector: this.injector },
    );
  }

  private t(key: string, params?: object): string {
    return this.translate.instant(key, params) as string;
  }
}

export default FieldsBeansPage;

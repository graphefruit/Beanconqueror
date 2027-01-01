import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  output,
  signal,
} from '@angular/core';

import {
  IonBackButton,
  IonButton,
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

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import { provideSettingsEditor } from '../../components/parameter/custom-parameter-editor';
import { FieldsPane } from '../../components/parameter/fields-bar/fields-pane';
import { ItemButtonDirective } from '../../directive/item-button.directive';
import { SearchbarNameDirective } from '../../directive/searchbar-name.directive';
import { Announcer } from '../../services/a11y/announcer.service';
import { appText } from '../../services/i18n/app-language';
import {
  BEAN_FIELD_PAGES,
  BeanFieldKey,
  beanFieldPatch,
  beanFieldRows,
  beanFieldsMatching,
} from '../../stores/beans/bean-field-rows-rules';
import { focusControl } from '../settings/group/focus-setting';
import { SettingsEditor } from '../settings/settings-editor';

/**
 * Fields › Beans › In the form: the fields of the bean form, those on
 * first, those off collapsed below with a search. Each switch is stored at
 * once; when that fails, the user is told and the stored value shows again.
 * A switched field moves to its new place; the focus moves with it, or to
 * "Not in the form" while that is collapsed, and the new place is said.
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
    IonButton,
    IonContent,
    IonIcon,
    IonList,
    IonItem,
    IonLabel,
    IonToggle,
    IonSearchbar,
    ItemButtonDirective,
    SearchbarNameDirective,
  ],
})
export class FieldsBeansPage {
  private readonly editor = inject(SettingsEditor);
  private readonly t = appText();
  private readonly announcer = inject(Announcer);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly setting = 'bean_manage_parameters';

  /** In a column of the overview; not set on its own page. */
  public readonly pane = input<FieldsPane>();
  /** The id for its heading, which names the column. */
  public readonly paneTitle = input<string>();
  /** Back of what stands alone in the place of the overview. */
  public readonly closed = output<void>();

  protected readonly page = BEAN_FIELD_PAGES[this.setting];
  protected readonly open = signal(false);
  protected readonly query = signal('');

  private readonly set = computed(() => this.editor.settings()[this.setting]);
  protected readonly rows = computed(() => beanFieldRows(this.set()));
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
        head: this.t(on ? this.page.title : 'FIELDS_NOT_IN_FORM'),
        count: on ? rows.count : rows.off.length,
      }),
    );
    afterNextRender(
      () => {
        const root = this.host.nativeElement;
        const target =
          root.querySelector<HTMLElement>(`#bean-field-${key}`) ??
          root.querySelector<HTMLElement>('#bean-fields-off-head');
        if (target) {
          void focusControl(target);
        }
      },
      { injector: this.injector },
    );
  }
}

export default FieldsBeansPage;

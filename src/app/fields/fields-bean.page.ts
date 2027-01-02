import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import {
  IonBackButton,
  IonButton,
  IonContent,
  IonHeader,
  IonIcon,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import {
  BeanFieldsEditorComponent,
  BeanFieldsTab,
} from '../../components/beans/bean-fields-editor/bean-fields-editor.component';
import { provideSettingsEditor } from '../../components/parameter/custom-parameter-editor';
import { FieldsBarComponent } from '../../components/parameter/fields-bar/fields-bar.component';
import { FieldsPane } from '../../components/parameter/fields-bar/fields-pane';

/**
 * Fields › Bean: what the form of every bean records and what its card shows, in two tabs. It
 * opens at the tab of its route (data `tab`) from Profile › Fields, and at the card from the
 * sheet "View" of the bean list, each in the stack of its tab. On a tablet it stands in a
 * column of the overview (`pane`).
 */
@Component({
  selector: 'app-fields-bean-page',
  templateUrl: './fields-bean.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  providers: [provideSettingsEditor()],
  imports: [
    TranslatePipe,
    BeanFieldsEditorComponent,
    FieldsBarComponent,
    IonHeader,
    IonBackButton,
    IonButton,
    IonContent,
    IonIcon,
  ],
})
export class FieldsBeanPage {
  private readonly data = inject(ActivatedRoute).snapshot.data;
  private readonly tabOfRoute: BeanFieldsTab =
    this.data.tab === 'card' ? 'card' : 'form';

  /** In a column of the overview; not set on its own page. */
  public readonly pane = input<FieldsPane>();
  /** The id for its heading, which names the column. */
  public readonly paneTitle = input<string>();
  /** The tab the overview asks for; not set on its own page. */
  public readonly tabInPane = input<BeanFieldsTab>();
  /** Changes each time the overview is opened. */
  public readonly opening = input(0);
  /** Another tab was chosen here. */
  public readonly tabChosen = output<BeanFieldsTab>();
  /** Back of what stands alone in the place of the overview. */
  public readonly closed = output<void>();

  protected readonly tab = linkedSignal(
    () => this.tabInPane() ?? this.tabOfRoute,
  );
  /** From the list of the beans back to it, else to Profile › Fields. */
  protected readonly back =
    (this.data.back as string | undefined) ?? '/home/profile/fields';
  /** Counts how often this page was opened, also by coming back to it. */
  protected readonly entered = signal(0);

  public ionViewWillEnter(): void {
    this.entered.update((count) => count + 1);
  }

  protected show(tab: BeanFieldsTab): void {
    this.tab.set(tab);
    this.tabChosen.emit(tab);
  }
}

export default FieldsBeanPage;

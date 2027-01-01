import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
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
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import {
  brewParametersOf,
  provideSettingsEditor,
} from '../../components/parameter/custom-parameter-editor';
import { FieldsBarComponent } from '../../components/parameter/fields-bar/fields-bar.component';
import { FieldsPane } from '../../components/parameter/fields-bar/fields-pane';
import { closeSheet } from '../../components/ui/sheet/open-sheet';
import { SettingsEditor } from '../settings/settings-editor';

/**
 * The template: the fields of every method without its own, kept in the
 * settings and changed in the same editor as the fields of a method. From
 * the page of the views it opens at the tab "Card" (route data `tab`), from the
 * fields of a method as a dialog over them, at their tab. On a tablet it stands in a
 * column of the overview (`pane`).
 */
@Component({
  selector: 'app-fields-template-page',
  templateUrl: './fields-template.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page' },
  providers: [provideSettingsEditor()],
  imports: [
    TranslatePipe,
    FieldsBarComponent,
    BrewFieldsEditorComponent,
    IonHeader,
    IonBackButton,
    IonButton,
    IonContent,
    IonIcon,
  ],
})
export class FieldsTemplatePage {
  private readonly editor = inject(SettingsEditor);
  private readonly tabOfRoute: FieldsTab =
    inject(ActivatedRoute).snapshot.data.tab === 'card' ? 'card' : 'form';

  /** In a column of the overview; not set on its own page. */
  public readonly pane = input<FieldsPane>();
  /** The id for its heading, which names the column. */
  public readonly paneTitle = input<string>();
  /** Back of what stands alone in the place of the overview. */
  public readonly closed = output<void>();

  /** The tab it opens at as a dialog or in a column; not set on its own page. */
  public readonly tabInDialog = input<FieldsTab>();
  protected readonly tab = linkedSignal(
    () => this.tabInDialog() ?? this.tabOfRoute,
  );

  protected readonly data = computed(() =>
    brewParametersOf(this.editor.settings()),
  );

  protected close(from: EventTarget | null): Promise<void> {
    return closeSheet(from);
  }
}

export default FieldsTemplatePage;

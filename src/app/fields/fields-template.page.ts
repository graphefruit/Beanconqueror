import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { IonBackButton, IonContent, IonHeader } from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../components/header/header.component';
import {
  BrewFieldsEditorComponent,
  FieldsTab,
} from '../../components/parameter/brew-fields-editor/brew-fields-editor.component';
import {
  brewParametersOf,
  provideSettingsEditor,
} from '../../components/parameter/custom-parameter-editor';
import { TabletLayoutService } from '../../services/tabletLayout/tablet-layout.service';
import { SettingsEditor } from '../settings/settings-editor';

/**
 * The template: the fields of every method without its own, kept in the
 * settings and changed in the same editor as the fields of a method. From
 * the page of the views it opens at the tab "Card" (route data `tab`).
 */
@Component({
  selector: 'app-fields-template-page',
  templateUrl: './fields-template.page.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'bq-page', '[class.bq-page--wide]': 'split()' },
  providers: [provideSettingsEditor()],
  imports: [
    TranslatePipe,
    HeaderComponent,
    BrewFieldsEditorComponent,
    IonHeader,
    IonBackButton,
    IonContent,
  ],
})
export class FieldsTemplatePage {
  private readonly editor = inject(SettingsEditor);
  protected readonly split = inject(TabletLayoutService).split;
  protected readonly tab: FieldsTab =
    inject(ActivatedRoute).snapshot.data.tab === 'card' ? 'card' : 'form';

  protected readonly data = computed(() =>
    brewParametersOf(this.editor.settings()),
  );
}

export default FieldsTemplatePage;

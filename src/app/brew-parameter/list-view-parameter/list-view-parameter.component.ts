import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
} from '@angular/core';

import {
  IonBackButton,
  IonContent,
  IonFooter,
  IonHeader,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { HeaderComponent } from '../../../components/header/header.component';
import {
  brewParametersOf,
  provideSettingsEditor,
} from '../../../components/parameter/custom-parameter-editor';
import { ListViewCustomParameterComponent } from '../../../components/parameter/list-view-custom-parameter/list-view-custom-parameter.component';
import { SettingsEditor } from '../../settings/settings-editor';

@Component({
  selector: 'list-view-parameter',
  templateUrl: './list-view-parameter.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideSettingsEditor()],
  imports: [
    ListViewCustomParameterComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    IonFooter,
  ],
})
export class ListViewParameterComponent {
  private readonly editor = inject(SettingsEditor);
  protected readonly settings = computed(() =>
    brewParametersOf(this.editor.settings()),
  );
}

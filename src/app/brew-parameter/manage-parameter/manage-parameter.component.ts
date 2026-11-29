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
import { ManageCustomParameterComponent } from '../../../components/parameter/manage-custom-parameter/manage-custom-parameter.component';
import { SettingsEditor } from '../../settings/settings-editor';

@Component({
  selector: 'manage-parameter',
  templateUrl: './manage-parameter.component.html',
  styleUrls: ['./manage-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideSettingsEditor()],
  imports: [
    ManageCustomParameterComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    IonFooter,
  ],
})
export class ManageParameterComponent {
  private readonly editor = inject(SettingsEditor);
  protected readonly settings = computed(() =>
    brewParametersOf(this.editor.settings()),
  );
}

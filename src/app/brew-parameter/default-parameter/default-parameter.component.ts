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
import { DefaultCustomParameterComponent } from '../../../components/parameter/default-custom-parameter/default-custom-parameter.component';
import { SettingsEditor } from '../../settings/settings-editor';

@Component({
  selector: 'default-parameter',
  templateUrl: './default-parameter.component.html',
  styleUrls: ['./default-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideSettingsEditor()],
  imports: [
    DefaultCustomParameterComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    IonFooter,
  ],
})
export class DefaultParameterComponent {
  private readonly editor = inject(SettingsEditor);
  protected readonly settings = computed(() =>
    brewParametersOf(this.editor.settings()),
  );
}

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
import { RepeatCustomParameterComponent } from '../../../components/parameter/repeat-custom-parameter/repeat-custom-parameter.component';
import { SettingsEditor } from '../../settings/settings-editor';

@Component({
  selector: 'app-repeat-parameter',
  templateUrl: './repeat-parameter.component.html',
  styleUrls: ['./repeat-parameter.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [provideSettingsEditor()],
  imports: [
    RepeatCustomParameterComponent,
    TranslatePipe,
    IonHeader,
    IonBackButton,
    IonContent,
    HeaderComponent,
    IonFooter,
  ],
})
export class RepeatParameterComponent {
  private readonly editor = inject(SettingsEditor);
  protected readonly settings = computed(() =>
    brewParametersOf(this.editor.settings()),
  );
}

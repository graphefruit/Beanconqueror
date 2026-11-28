import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonCard,
  IonCardContent,
  IonCardTitle,
  IonCheckbox,
  IonItem,
} from '@ionic/angular';

import { TranslatePipe } from '@ngx-translate/core';

import { ControlDescriptionDirective } from '../../../directive/control-description.directive';
import { SettingsEditor } from '../settings-editor';

@Component({
  selector: 'app-settings-features',
  templateUrl: './settings-features.component.html',
  styleUrl: './settings-section.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    TranslatePipe,
    ControlDescriptionDirective,
    IonCard,
    IonCardContent,
    IonCardTitle,
    IonCheckbox,
    IonItem,
  ],
})
export class SettingsFeaturesComponent {
  protected readonly editor = new SettingsEditor();
  protected readonly settings = this.editor.settings;
}
